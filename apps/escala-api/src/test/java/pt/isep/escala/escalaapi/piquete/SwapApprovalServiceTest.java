package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.assertj.core.api.InstanceOfAssertFactories;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.auth.SignedInMember;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.member.ServiceFunction;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.piquete.SwapRefusals.SwapRefusal;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;
import pt.isep.escala.escalaapi.unavailability.UnavailabilityPeriods;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;

/**
 * The branches of the supervisor's approval of a swap (SCRUM-74) the integration test does not walk: who may decide,
 * a swap no longer waiting, shifts that changed, a check no longer valid or asked again (SCRUM-229), swap checks instead
 * of the evaluations, a reason that is missing or too long, and deciding twice.
 */
@ExtendWith(MockitoExtension.class)
class SwapApprovalServiceTest {

	private static final Instant NOW = Instant.parse("2026-12-01T10:00:00Z");

	private static final UUID ME = UUID.randomUUID();

	private static final UUID COLLEAGUE = UUID.randomUUID();

	private static final UUID BOSS = UUID.randomUUID();

	@Mock
	SwapRequestRepository requests;

	@Mock
	AssignmentRepository assignments;

	@Mock
	MemberRepository members;

	@Mock
	Notifications notifications;

	@Mock
	SwapCheckRepository swapChecks;

	@Mock
	SwapChecks evaluations;

	@Mock
	CorpsSettingsService settings;

	@Mock
	UnavailabilityPeriods unavailabilities;

	@Mock
	SlotRepository slots;

	private SwapRequestService service;

	private SwapController http;

	private Assignment mine;

	private Assignment theirs;

	private Member boss;

	@BeforeEach
	void setUp() {
		service = new SwapRequestService(requests, assignments, members, notifications, swapChecks, evaluations,
				Clock.fixed(NOW, ZoneOffset.UTC), Duration.ofHours(2), settings, unavailabilities, slots);
		lenient().when(slots.findById(any())).thenAnswer(call -> Optional.of(
				new Slot(call.getArgument(0), SlotRole.DRIVER, SlotStatus.FILLED, UUID.randomUUID())));
		http = new SwapController(service);
		mine = shift(ME, NOW.plus(Duration.ofDays(4)));
		theirs = shift(COLLEAGUE, NOW.plus(Duration.ofDays(1)));
		boss = person(BOSS, AccessRole.SUPERVISOR);
		lenient().when(members.findById(BOSS)).thenReturn(Optional.of(boss));
		lenient().when(settings.canApprove(boss)).thenReturn(true);
		Member me = person(ME, AccessRole.MEMBER);
		Member colleague = person(COLLEAGUE, AccessRole.MEMBER);
		lenient().when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		lenient().when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		lenient().when(members.findByActiveTrue()).thenReturn(List.of(me, colleague, boss));
	}

	@Test
	@DisplayName("TC-SCRUM-74-01 with approval on, accepting checks each member for the shift they take, then waits")
	void acceptWaitsAndAsksTheSupervisor() {
		when(settings.approvalRequired()).thenReturn(true);
		when(settings.approvers(ME, COLLEAGUE)).thenReturn(List.of(boss));
		eligible(mine);
		eligible(theirs);
		SwapRequest request = stored(pending());
		UUID swapId = request.getId();
		SignedInMember colleague = new SignedInMember(COLLEAGUE, AccessRole.MEMBER);

		// The evaluations the shifts have are of the members who leave them: swap checks are asked first
		assertThatThrownBy(() -> http.accept(swapId, colleague)).isInstanceOf(SwapRefusals.SwapAwaiting.class);
		verify(evaluations).request(request, mine, theirs);
		when(swapChecks.findBySwapRequestId(swapId)).thenReturn(bothChecksEligible(swapId));
		service.applyWhenEligible(swapId);

		assertThat(request.getStatus()).isEqualTo(SwapRequest.Status.AWAITING_APPROVAL);
		assertThat(mine.getMemberId()).isEqualTo(ME);
		verify(notifications).swapDecision(eq(BOSS), eq(NotificationType.SWAP_APPROVAL_REQUESTED), any(), any(), any(),
				any(), any(), any(), eq(request.getId()), any(), any(), isNull());
		// Waiting: the colleague cannot accept it again, and a second wait asks nobody twice
		assertThat(request.awaitApproval(NOW)).isFalse();
	}

	@Test
	@DisplayName("only a supervisor who may approve, and not one of the two members, decides; others get 403")
	void onlyAnApproverDecides() {
		SwapRequest request = stored(waiting());
		Member stranger = person(UUID.randomUUID(), AccessRole.SUPERVISOR);
		when(members.findById(stranger.getId())).thenReturn(Optional.of(stranger));
		UUID swapId = request.getId();
		UUID strangerId = stranger.getId();

		assertThatThrownBy(() -> service.approve(strangerId, swapId)).isInstanceOf(ResponseStatusException.class)
				.extracting(e -> ((ResponseStatusException) e).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
		Member supervisorOnIt = person(ME, AccessRole.SUPERVISOR);
		when(members.findById(ME)).thenReturn(Optional.of(supervisorOnIt));
		when(settings.canApprove(supervisorOnIt)).thenReturn(true);
		assertThatThrownBy(() -> service.reject(ME, swapId, "No")).isInstanceOf(ResponseStatusException.class);
		assertThat(request.getStatus()).isEqualTo(SwapRequest.Status.AWAITING_APPROVAL);
	}

	@Test
	@DisplayName("RNF04 a swap is approved only while waiting, with the same holders, and a check still valid")
	void approveRefusals() {
		SwapRequest notWaiting = stored(pending());
		UUID notWaitingId = notWaiting.getId();
		assertThatThrownBy(() -> service.approve(BOSS, notWaitingId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap is no longer waiting for approval.");

		SwapRequest request = stored(waiting());
		UUID swapId = request.getId();
		when(assignments.findById(mine.getId())).thenReturn(Optional.of(mine));
		when(assignments.findById(theirs.getId())).thenReturn(Optional.of(theirs));
		mine.giveTo(UUID.randomUUID());
		assertThatThrownBy(() -> service.approve(BOSS, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be done: the shifts have changed.");
		mine.giveTo(ME);

		// Current eligible evaluations of the members who leave, and no swap checks: the check is not valid
		eligible(mine);
		eligible(theirs);
		assertThatThrownBy(() -> service.approve(BOSS, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be approved: its eligibility check is no longer valid.");
		assertThat(mine.getMemberId()).isEqualTo(ME);
	}

	@Test
	@DisplayName("RNF04 an unavailability declared over the shift a member takes refuses the approval")
	void approveRefusedWhenAMemberBecameUnavailable() {
		SwapRequest request = stored(waiting());
		UUID swapId = request.getId();
		lenient().when(swapChecks.findBySwapRequestId(swapId)).thenReturn(bothChecksEligible(swapId));
		lenient().when(unavailabilities.overlapping(COLLEAGUE, mine.getStartsAt(), mine.getEndsAt()))
				.thenReturn(List.of(new UnavailabilityPeriods.Period(mine.getStartsAt(), mine.getEndsAt())));

		assertThatThrownBy(() -> service.approve(BOSS, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be approved: its eligibility check is no longer valid.");
		// Known without the worker, so nothing is asked again
		verify(evaluations, never()).request(any(), any(), any());
		assertThat(request.getStatus()).isEqualTo(SwapRequest.Status.AWAITING_APPROVAL);
		assertThat(mine.getMemberId()).isEqualTo(ME);
	}

	@Test
	@DisplayName("TC-SCRUM-229-01 a check still to answer keeps the swap waiting: approving asks with the facts of now, holding the swap")
	void approveWaitsForTheChecksAskedAgain() {
		SwapRequest request = stored(waiting());
		UUID swapId = request.getId();
		SwapCheck answered = bothChecksEligible(swapId).getFirst();
		SwapCheck asked = new SwapCheck(UUID.randomUUID(), swapId, COLLEAGUE, mine.getSlotId());
		when(swapChecks.findBySwapRequestId(swapId)).thenReturn(List.of(answered, asked));

		assertThatThrownBy(() -> service.approve(BOSS, swapId)).isInstanceOf(SwapRefusals.CheckPending.class);

		InOrder order = inOrder(requests, evaluations);
		order.verify(requests).lock(swapId);
		order.verify(requests).findById(swapId);
		order.verify(evaluations).request(request, mine, theirs);
		order.verify(evaluations).retryFailed(request, mine, theirs);
		assertThat(request.getStatus()).isEqualTo(SwapRequest.Status.AWAITING_APPROVAL);
		assertThat(mine.getMemberId()).isEqualTo(ME);
		var response = new SwapRefusals().checkPending(new SwapRefusals.CheckPending(),
				new MockHttpServletRequest("POST", "/api/v1/swaps/x/approve"));
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
		assertThat(response.getBody()).containsEntry("message", "Check pending").doesNotContainKey("errors");
	}

	@Test
	@DisplayName("TC-SCRUM-229-02 both members refused by the new checks: the supervisor reads the reason of each, and nothing is asked again")
	void approveRefusedSaysWhyOfEachMember() {
		SwapRequest request = stored(waiting());
		UUID swapId = request.getId();
		SwapCheck requesterSide = new SwapCheck(UUID.randomUUID(), swapId, ME, theirs.getSlotId());
		SwapCheck colleagueSide = new SwapCheck(UUID.randomUUID(), swapId, COLLEAGUE, mine.getSlotId());
		requesterSide.evaluated(Assignment.INELIGIBLE, List.of("RN12"), "REGRAS_V1", NOW, UUID.randomUUID());
		colleagueSide.evaluated(Assignment.INELIGIBLE, List.of("RN12"), "REGRAS_V1", NOW, UUID.randomUUID());
		when(swapChecks.findBySwapRequestId(swapId)).thenReturn(List.of(requesterSide, colleagueSide));

		assertThatThrownBy(() -> service.approve(BOSS, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be approved. N-" + ME + ": " + requesterSide.refusal() + " N-" + COLLEAGUE
						+ ": " + colleagueSide.refusal())
				.extracting(refused -> ((SwapRefusals.SwapRefusal) refused).detail().members()).asInstanceOf(InstanceOfAssertFactories.LIST)
				.containsExactly(new RefusalDetail.MemberRefusal("N-" + ME, requesterSide.rules()),
						new RefusalDetail.MemberRefusal("N-" + COLLEAGUE, colleagueSide.rules()));

		verify(evaluations, never()).retryFailed(any(), any(), any());
		assertThat(request.getStatus()).isEqualTo(SwapRequest.Status.AWAITING_APPROVAL);
		assertThat(mine.getMemberId()).isEqualTo(ME);
	}

	@Test
	@DisplayName("RNF04 a swap whose shift has already started cannot be approved")
	void approveRefusedOnceAShiftStarted() {
		theirs = shift(COLLEAGUE, NOW.minus(Duration.ofHours(1)));
		SwapRequest request = stored(waiting());
		UUID swapId = request.getId();

		assertThatThrownBy(() -> service.approve(BOSS, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be approved: one of the shifts has already started.");
		assertThat(theirs.getMemberId()).isEqualTo(COLLEAGUE);
	}

	@Test
	@DisplayName("two eligible swap checks newer than the request let the supervisor approve; approving again is the same")
	void approveWithSwapChecksAndTwice() {
		SwapRequest request = stored(waiting());
		UUID swapId = request.getId();
		when(assignments.findById(mine.getId())).thenReturn(Optional.of(mine));
		when(assignments.findById(theirs.getId())).thenReturn(Optional.of(theirs));
		when(swapChecks.findBySwapRequestId(swapId)).thenReturn(bothChecksEligible(swapId));

		SwapResponse approved = http.approve(swapId, new SignedInMember(BOSS, AccessRole.SUPERVISOR));
		SwapResponse again = service.approve(BOSS, swapId);

		assertThat(approved.status()).isEqualTo(SwapRequest.Status.ACCEPTED);
		assertThat(again.status()).isEqualTo(SwapRequest.Status.ACCEPTED);
		assertThat(request.getDecidedBy()).isEqualTo(BOSS);
		assertThat(mine.getMemberId()).isEqualTo(COLLEAGUE);
		assertThat(theirs.getMemberId()).isEqualTo(ME);
		verify(notifications, times(3)).swapApplied(any(), any(), any(), any(), any(), any(), any(), eq(swapId), any(),
				any());
	}

	@Test
	@DisplayName("TC-SCRUM-74-02 a rejection needs a reason of at most 500 characters, tells both members, and counts once")
	void rejectNeedsAReasonAndCountsOnce() {
		SwapRequest request = stored(waiting());
		UUID swapId = request.getId();
		String tooLong = "x".repeat(501);

		assertThatThrownBy(() -> service.reject(BOSS, swapId, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.reject(BOSS, swapId, "  ")).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.reject(BOSS, swapId, tooLong)).isInstanceOf(InvalidRequestException.class);

		SwapResponse rejected = http.reject(swapId, new Rejection(" Needed for the drill. ", null),
				new SignedInMember(BOSS, AccessRole.SUPERVISOR));
		SwapResponse again = service.reject(BOSS, swapId, "Needed for the drill.");

		assertThat(rejected.status()).isEqualTo(SwapRequest.Status.REJECTED);
		assertThat(rejected.rejectionReason()).isEqualTo("Needed for the drill.");
		assertThat(again.status()).isEqualTo(SwapRequest.Status.REJECTED);
		verify(notifications, times(2)).swapDecision(any(), eq(NotificationType.SWAP_REJECTED), any(), any(), any(),
				any(), any(), any(), eq(swapId), any(), any(), eq("Needed for the drill."));
		assertThatThrownBy(() -> service.approve(BOSS, swapId)).isInstanceOf(SwapRefusal.class);
		assertThatThrownBy(() -> http.reject(swapId, null, new SignedInMember(BOSS, AccessRole.SUPERVISOR)))
				.isInstanceOf(InvalidRequestException.class);
	}

	@Test
	@DisplayName("a swap still pending cannot be rejected by the supervisor")
	void rejectOnlyWhileWaiting() {
		SwapRequest request = stored(pending());
		UUID swapId = request.getId();

		assertThatThrownBy(() -> service.reject(BOSS, swapId, "No")).isInstanceOf(SwapRefusal.class);
		verify(notifications, never()).swapDecision(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(),
				any(), any());
	}

	@Test
	@DisplayName("a supervisor who may approve reads a swap once it went to the supervisor, not before")
	void approverReadsOnlyWhatWentToTheSupervisor() {
		SwapRequest notYet = stored(pending());
		UUID notYetId = notYet.getId();
		assertThatThrownBy(() -> service.get(BOSS, notYetId)).isInstanceOf(ResponseStatusException.class);

		SwapRequest request = stored(waiting());
		assertThat(service.get(BOSS, request.getId()).status()).isEqualTo(SwapRequest.Status.AWAITING_APPROVAL);
	}

	@Test
	@DisplayName("RNF05 an approval and a rejection sent at once: the second answers 409 already_closed")
	void decidedMeanwhileIsAConflict() {
		var response = new SwapRefusals().decidedMeanwhile(new MockHttpServletRequest("POST", "/api/v1/swaps/x/approve"));
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
		assertThat(response.getBody()).containsEntry("message", "This swap is no longer waiting for approval.");
	}

	private List<SwapCheck> bothChecksEligible(UUID swapId) {
		SwapCheck requesterSide = new SwapCheck(UUID.randomUUID(), swapId, ME, theirs.getSlotId());
		SwapCheck colleagueSide = new SwapCheck(UUID.randomUUID(), swapId, COLLEAGUE, mine.getSlotId());
		requesterSide.evaluated(Assignment.ELIGIBLE, List.of(), "REGRAS_V1", NOW.plusSeconds(1), UUID.randomUUID());
		colleagueSide.evaluated(Assignment.ELIGIBLE, List.of(), "REGRAS_V1", NOW.plusSeconds(1), UUID.randomUUID());
		return List.of(requesterSide, colleagueSide);
	}

	private SwapRequest pending() {
		return new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
	}

	private SwapRequest waiting() {
		SwapRequest request = pending();
		request.awaitApproval(NOW);
		return request;
	}

	private SwapRequest stored(SwapRequest request) {
		when(requests.findById(request.getId())).thenReturn(Optional.of(request));
		lenient().when(assignments.findById(mine.getId())).thenReturn(Optional.of(mine));
		lenient().when(assignments.findById(theirs.getId())).thenReturn(Optional.of(theirs));
		return request;
	}

	private static Assignment shift(UUID memberId, Instant start) {
		Assignment assignment = new Assignment(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
				UUID.randomUUID(), memberId, SlotRole.DRIVER, start, start.plus(Duration.ofHours(12)), start);
		assignment.confirm(start);
		return assignment;
	}

	private static void eligible(Assignment assignment) {
		assignment.evaluated(Assignment.ELIGIBLE, List.of(), "REGRAS_V1", assignment.getChangedAt().plusSeconds(1),
				UUID.randomUUID());
	}

	private static Member person(UUID id, AccessRole role) {
		Member member = org.mockito.Mockito.mock(Member.class);
		lenient().when(member.getId()).thenReturn(id);
		lenient().when(member.getFullName()).thenReturn("N-" + id);
		lenient().when(member.getAccessRole()).thenReturn(role);
		lenient().when(member.getFunctions()).thenReturn(Set.copyOf(EnumSet.of(ServiceFunction.DRIVER)));
		return member;
	}
}
