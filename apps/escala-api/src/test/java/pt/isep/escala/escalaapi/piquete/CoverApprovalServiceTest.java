package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.auth.SignedInMember;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;
import pt.isep.escala.escalaapi.unavailability.UnavailabilityPeriods;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;

/**
 * The branches of the supervisor's approval of a cover (SCRUM-74 AC4) the integration test does not walk: who may
 * decide, a request no longer waiting, a shift that started, a member no longer free (RNF04), a decision stored first
 * by someone else, a reason that is missing or too long, and deciding twice (RNF05).
 */
@ExtendWith(MockitoExtension.class)
class CoverApprovalServiceTest {

	private static final Instant NOW = Instant.parse("2026-12-01T10:00:00Z");

	private static final Instant STARTS = NOW.plus(Duration.ofDays(2));

	private static final Instant ENDS = STARTS.plus(Duration.ofHours(12));

	private static final UUID BOSS = UUID.randomUUID();

	private static final UUID VACATED = UUID.randomUUID();

	private static final UUID TAKER = UUID.randomUUID();

	@Mock
	CoverRequestRepository requests;

	@Mock
	CoverOfferRepository offers;

	@Mock
	SlotRepository slots;

	@Mock
	AssignmentRepository assignments;

	@Mock
	MemberRepository members;

	@Mock
	UnavailabilityPeriods unavailabilities;

	@Mock
	CoverRequestService covers;

	@Mock
	CoverAcceptService accepts;

	@Mock
	CorpsSettingsService settings;

	@Mock
	Notifications notifications;

	private CoverApprovalService service;

	@BeforeEach
	void setUp() {
		service = new CoverApprovalService(requests, offers, slots, assignments, members, unavailabilities, covers, accepts,
				settings, notifications, Clock.fixed(NOW, ZoneOffset.UTC));
		Member boss = person(BOSS, "Boss");
		lenient().when(members.findById(BOSS)).thenReturn(Optional.of(boss));
		lenient().when(settings.canApprove(boss)).thenReturn(true);
		Member vacated = person(VACATED, "Ana Silva");
		Member taker = person(TAKER, "Rui Costa");
		lenient().when(members.findById(VACATED)).thenReturn(Optional.of(vacated));
		lenient().when(members.findById(TAKER)).thenReturn(Optional.of(taker));
	}

	@Test
	@DisplayName("the supervisor reads who leaves and who accepted; an unknown request is 404")
	void readTheRequest() {
		CoverRequest request = stored(awaiting(STARTS));

		CoverApprovalService.CoverView view = service.get(request.getId());

		assertThat(view.status()).isEqualTo("AWAITING");
		assertThat(view.vacatedMemberName()).isEqualTo("Ana Silva");
		assertThat(view.awaitingMemberName()).isEqualTo("Rui Costa");
		UUID unknown = UUID.randomUUID();
		assertThatThrownBy(() -> service.get(unknown)).isInstanceOf(CoverAcceptService.NotAsked.class);
	}

	@Test
	@DisplayName("only a supervisor who may approve, and neither member of the cover, decides; others get 403")
	void onlyAnApproverDecides() {
		CoverRequest request = stored(awaiting(STARTS));
		UUID id = request.getId();
		UUID stranger = UUID.randomUUID();

		assertThatThrownBy(() -> service.approve(stranger, id)).isInstanceOf(ResponseStatusException.class);
		Member vacatedSupervisor = person(VACATED, "Ana Silva");
		when(members.findById(VACATED)).thenReturn(Optional.of(vacatedSupervisor));
		when(settings.canApprove(vacatedSupervisor)).thenReturn(true);
		assertThatThrownBy(() -> service.reject(VACATED, id, "No", null)).isInstanceOf(ResponseStatusException.class)
				.extracting(e -> ((ResponseStatusException) e).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
	}

	@Test
	@DisplayName("RNF04 a cover is approved only while waiting, before its shift, and while the member is still free")
	void approveRefusals() {
		CoverRequest open = stored(new CoverRequest(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
				SlotRole.DRIVER, STARTS, ENDS, VACATED, CoverRequest.Reason.CANNOT_COME, NOW));
		assertRefused(open.getId(), CoverAcceptService.Refusal.NOT_AWAITING, null);

		CoverRequest started = stored(awaiting(NOW.minusSeconds(1)));
		assertRefused(started.getId(), CoverAcceptService.Refusal.CLOSED, null);

		CoverRequest request = stored(awaiting(STARTS));
		UUID id = request.getId();
		CoverOffer offer = new CoverOffer(UUID.randomUUID(), id, TAKER, NOW);
		when(offers.findByCoverRequestIdAndMemberId(id, TAKER)).thenReturn(Optional.of(offer));
		when(unavailabilities.overlapping(TAKER, STARTS, ENDS))
				.thenReturn(List.of(new UnavailabilityPeriods.Period(STARTS, ENDS)));
		assertRefused(id, CoverAcceptService.Refusal.NO_LONGER_ELIGIBLE, CoverOffer.Withdrawal.UNAVAILABLE);

		when(unavailabilities.overlapping(TAKER, STARTS, ENDS)).thenReturn(List.of());
		when(assignments.findByMemberIdAndStatusAndStartsAtBeforeAndEndsAtAfter(TAKER, Assignment.Status.CONFIRMED, ENDS,
				STARTS)).thenReturn(List.of(mock(Assignment.class)));
		assertRefused(id, CoverAcceptService.Refusal.NO_LONGER_ELIGIBLE, CoverOffer.Withdrawal.ON_DUTY);

		// Free again, but another decision was stored first
		when(assignments.findByMemberIdAndStatusAndStartsAtBeforeAndEndsAtAfter(TAKER, Assignment.Status.CONFIRMED, ENDS,
				STARTS)).thenReturn(List.of());
		offer.evaluated(CoverOffer.ELIGIBLE, "", "REGRAS_V6", NOW, true);
		offer.accept(NOW);
		when(requests.approve(id, TAKER, BOSS, NOW, CoverRequest.Status.AWAITING, CoverRequest.Status.FILLED))
				.thenReturn(0);
		assertRefused(id, CoverAcceptService.Refusal.NOT_AWAITING, null);
		verify(assignments, never()).save(any());
	}

	@Test
	@DisplayName("TC-SCRUM-204-04 a cover is not approved while its member is checked again, nor when the rules refuse them")
	void approveWaitsForTheNewCheck() {
		CoverRequest request = stored(awaiting(STARTS));
		UUID id = request.getId();
		CoverOffer before = new CoverOffer(UUID.randomUUID(), id, TAKER, NOW);
		before.evaluated(CoverOffer.ELIGIBLE, "", "REGRAS_V6", NOW, true);
		before.accept(NOW);
		when(offers.findByCoverRequestIdAndMemberId(id, TAKER)).thenReturn(Optional.of(before));
		when(covers.checkAgainIfShiftsChanged(request, before)).thenReturn(true);
		assertBlocked(id, "Check pending");

		// The check is asked, and the acceptance still waits: before the answer, and after it
		CoverOffer again = before.checkedAgain(UUID.randomUUID(), request.isOpen(), NOW);
		when(offers.findByCoverRequestIdAndMemberId(id, TAKER)).thenReturn(Optional.of(again));
		assertBlocked(id, "Check pending");
		again.evaluated(CoverOffer.INELIGIBLE, "RN07,RN12", "REGRAS_V6", NOW, false);
		assertBlocked(id, "Not enough rest between this shift and another one. Over the weekly hours limit with this shift.");
		assertThat(again.isAccepted()).isTrue();

		// A check that could not be made refuses too
		CoverOffer failed = before.checkedAgain(UUID.randomUUID(), request.isOpen(), NOW);
		failed.failed(NOW);
		when(offers.findByCoverRequestIdAndMemberId(id, TAKER)).thenReturn(Optional.of(failed));
		assertBlocked(id, "The eligibility rules refuse this assignment.");
		assertThat(failed.isAccepted()).isTrue();
		verify(assignments, never()).save(any());
	}

	@Test
	@DisplayName("RNF05 approving again what this supervisor already approved answers the same assignment")
	void approveTwice() {
		CoverRequest filled = stored(awaiting(STARTS));
		ReflectionTestUtils.setField(filled, "status", CoverRequest.Status.FILLED);
		ReflectionTestUtils.setField(filled, "decidedBy", BOSS);
		CoverAcceptService.Accepted same = new CoverAcceptService.Accepted(filled.getId(), filled.getSlotId(),
				filled.getPiqueteId(), UUID.randomUUID(), SlotRole.DRIVER, STARTS, ENDS, NOW);
		when(accepts.accepted(filled)).thenReturn(same);

		assertThat(service.approve(BOSS, filled.getId())).isSameAs(same);
	}

	@Test
	@DisplayName("TC-SCRUM-74-04 a rejection needs a reason, tells the member, asks the others again, and counts once")
	void rejectNeedsAReasonAndCountsOnce() {
		CoverRequest request = stored(awaiting(STARTS));
		UUID id = request.getId();
		CoverOffer offer = new CoverOffer(UUID.randomUUID(), id, TAKER, NOW);
		offer.evaluated(CoverOffer.ELIGIBLE, "", "REGRAS_V1", NOW, true);
		offer.accept(NOW);
		when(offers.findByCoverRequestIdAndMemberId(id, TAKER)).thenReturn(Optional.of(offer));
		String tooLong = "x".repeat(501);

		assertThatThrownBy(() -> service.reject(BOSS, id, null, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.reject(BOSS, id, tooLong, null)).isInstanceOf(InvalidRequestException.class);

		CoverApprovalService.CoverView rejected = service.reject(BOSS, id, " On leave that night. ", null);
		CoverApprovalService.CoverView again = service.reject(BOSS, id, "On leave that night.", null);

		assertThat(rejected.status()).isEqualTo("OPEN");
		assertThat(rejected.rejectionReason()).isEqualTo("On leave that night.");
		assertThat(again.status()).isEqualTo("OPEN");
		assertThat(offer.getWithdrawnReason()).isEqualTo(CoverOffer.Withdrawal.REJECTED);
		verify(notifications).coverDecision(eq(TAKER), eq(NotificationType.COVER_REJECTED), any(), any(), any(), any(),
				eq(id), eq("DRIVER"), eq("On leave that night."));
		verify(covers, times(1)).reoffer(request);
		// A different reason on a request no longer waiting is refused
		assertRefusedReject(id);
	}

	@Test
	@DisplayName("RNF05 a late retry of a rejection does not reject the next member's acceptance")
	void lateRejectLeavesTheNextMember() {
		CoverRequest request = stored(awaiting(STARTS));
		UUID id = request.getId();
		UUID rejectedBefore = UUID.randomUUID();
		CoverOffer earlier = new CoverOffer(UUID.randomUUID(), id, rejectedBefore, NOW);
		earlier.evaluated(CoverOffer.ELIGIBLE, "", "REGRAS_V1", NOW, true);
		earlier.accept(NOW);
		earlier.rejected(NOW);
		when(offers.findByCoverRequestIdAndMemberId(id, rejectedBefore)).thenReturn(Optional.of(earlier));
		UUID neverAsked = UUID.randomUUID();

		CoverApprovalService.CoverView view = new CoverRequestController(null, service, null, null).reject(id,
				new Rejection("Not this one.", rejectedBefore), new SignedInMember(BOSS, AccessRole.SUPERVISOR));

		assertThat(view.status()).isEqualTo("AWAITING");
		assertThat(view.awaitingMemberId()).isEqualTo(TAKER);
		assertThatThrownBy(() -> service.reject(BOSS, id, "Not this one.", neverAsked))
				.isInstanceOf(CoverAcceptService.Refused.class);
		verify(covers, never()).reoffer(any());
		// Naming the member who waits rejects as before
		when(offers.findByCoverRequestIdAndMemberId(id, TAKER)).thenReturn(Optional.empty());
		assertThat(service.reject(BOSS, id, "Not this one.", TAKER).status()).isEqualTo("OPEN");
	}

	@Test
	@DisplayName("an approval and a rejection sent at once: the second answers 409 not_awaiting")
	void decidedMeanwhileIsAConflict() {
		var response = new CoverRequestController(null, service, null, null)
				.decidedMeanwhile(new MockHttpServletRequest("POST", "/api/v1/cover-requests/x/approve"));
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
		assertThat(response.getBody()).containsEntry("code", "not_awaiting");
	}

	@Test
	@DisplayName("SCRUM-74 a second tap while waiting answers the same wait; a request another member made wait is refused")
	void acceptWhileWaiting() {
		CoverAcceptService accept = new CoverAcceptService(requests, offers, slots, assignments, covers,
				Clock.fixed(NOW, ZoneOffset.UTC), new SimpleMeterRegistry(), settings, notifications);
		CoverRequest request = stored(awaiting(STARTS));
		UUID id = request.getId();
		CoverOffer mine = new CoverOffer(UUID.randomUUID(), id, TAKER, NOW);
		mine.evaluated(CoverOffer.ELIGIBLE, "", "REGRAS_V1", NOW, true);
		mine.accept(NOW);
		when(offers.findByCoverRequestIdAndMemberId(id, TAKER)).thenReturn(Optional.of(mine));

		var outcome = new CoverRequestController(accept, service, null, null).accept(id, new SignedInMember(TAKER, AccessRole.MEMBER));
		assertThat(outcome.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
		assertThat(outcome.getBody()).isInstanceOf(CoverAcceptService.Awaiting.class);

		// Another member asked: the request was open when read, but someone else's acceptance was stored first
		UUID other = UUID.randomUUID();
		CoverRequest open = stored(new CoverRequest(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
				SlotRole.DRIVER, STARTS, ENDS, VACATED, CoverRequest.Reason.CANNOT_COME, NOW));
		CoverOffer theirs = new CoverOffer(UUID.randomUUID(), open.getId(), other, NOW);
		theirs.evaluated(CoverOffer.ELIGIBLE, "", "REGRAS_V1", NOW, true);
		when(offers.findByCoverRequestIdAndMemberId(open.getId(), other)).thenReturn(Optional.of(theirs));
		when(settings.approvalRequired()).thenReturn(true);
		when(requests.await(open.getId(), other, NOW, CoverRequest.Status.OPEN, CoverRequest.Status.AWAITING))
				.thenAnswer(invocation -> {
					ReflectionTestUtils.setField(open, "status", CoverRequest.Status.AWAITING);
					return 0;
				});
		UUID openId = open.getId();
		assertThatThrownBy(() -> accept.accept(openId, other)).isInstanceOf(CoverAcceptService.Refused.class)
				.extracting(e -> ((CoverAcceptService.Refused) e).refusal())
				.isEqualTo(CoverAcceptService.Refusal.AWAITING_APPROVAL);
	}

	private void assertRefused(UUID id, CoverAcceptService.Refusal refusal, CoverOffer.Withdrawal reason) {
		assertThatThrownBy(() -> service.approve(BOSS, id)).isInstanceOf(CoverAcceptService.Refused.class)
				.satisfies(e -> {
					assertThat(((CoverAcceptService.Refused) e).refusal()).isEqualTo(refusal);
					assertThat(((CoverAcceptService.Refused) e).reason()).isEqualTo(reason);
				});
	}

	private void assertBlocked(UUID id, String why) {
		assertThatThrownBy(() -> service.approve(BOSS, id)).isInstanceOf(CoverAcceptService.CheckBlocked.class).hasMessage(why);
	}

	private void assertRefusedReject(UUID id) {
		assertThatThrownBy(() -> service.reject(BOSS, id, "Another reason", null)).isInstanceOf(CoverAcceptService.Refused.class);
	}

	// A request whose member accepted and that waits for the supervisor
	private static CoverRequest awaiting(Instant startsAt) {
		CoverRequest request = new CoverRequest(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), SlotRole.DRIVER,
				startsAt, startsAt.plus(Duration.ofHours(12)), VACATED, CoverRequest.Reason.CANNOT_COME, NOW);
		ReflectionTestUtils.setField(request, "status", CoverRequest.Status.AWAITING);
		ReflectionTestUtils.setField(request, "awaitingMemberId", TAKER);
		ReflectionTestUtils.setField(request, "awaitingSince", NOW);
		return request;
	}

	private CoverRequest stored(CoverRequest request) {
		lenient().when(requests.findById(request.getId())).thenReturn(Optional.of(request));
		return request;
	}

	private static Member person(UUID id, String name) {
		Member member = mock(Member.class);
		lenient().when(member.getId()).thenReturn(id);
		lenient().when(member.getFullName()).thenReturn(name);
		return member;
	}
}
