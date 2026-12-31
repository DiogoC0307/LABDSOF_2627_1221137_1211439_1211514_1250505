package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.auth.SignedInMember;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.member.ServiceFunction;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.piquete.SwapRefusals.SwapRefusal;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;

/**
 * The branches of a swap request the integration test does not walk (SCRUM-68, SCRUM-69): a missing body, the same
 * person, the wrong function, a second ask, a second decline, who may see the request, and accepting so the holders
 * exchange.
 */
@ExtendWith(MockitoExtension.class)
class SwapRequestServiceTest {

	private static final Instant NOW = Instant.parse("2026-12-01T10:00:00Z");

	private static final UUID ME = UUID.randomUUID();

	private static final UUID COLLEAGUE = UUID.randomUUID();

	private static final UUID BOSS = UUID.randomUUID();

	private static final UUID ADMIN = UUID.randomUUID();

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
	pt.isep.escala.escalaapi.settings.CorpsSettingsService settings;

	@Mock
	SlotRepository slots;

	private SwapRequestService service;

	private SwapController http;

	private Assignment mine;

	private Assignment theirs;

	@BeforeEach
	void setUp() {
		Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
		service = new SwapRequestService(requests, assignments, members, notifications, swapChecks, evaluations, clock,
				Duration.ofHours(2), settings,
				mock(pt.isep.escala.escalaapi.unavailability.UnavailabilityPeriods.class), slots);
		lenient().when(slots.findById(any())).thenAnswer(call -> Optional.of(
				new Slot(call.getArgument(0), SlotRole.DRIVER, SlotStatus.FILLED, UUID.randomUUID())));
		http = new SwapController(service);
		mine = shift(ME, SlotRole.DRIVER, NOW.plus(Duration.ofDays(4)));
		theirs = shift(COLLEAGUE, SlotRole.DRIVER, NOW.plus(Duration.ofDays(1)));
	}

	@Test
	@DisplayName("a request needs both slots, and they must be two different shifts")
	void missingOrSameSlot() {
		UUID mineSlot = mine.getSlotId();
		UUID theirsSlot = theirs.getSlotId();
		SwapAsk missingColleague = new SwapAsk(mineSlot, null);
		SwapAsk missingOwn = new SwapAsk(null, theirsSlot);
		SwapAsk sameSlot = new SwapAsk(mineSlot, mineSlot);
		assertThatThrownBy(() -> service.ask(ME, null)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.ask(ME, missingColleague)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.ask(ME, missingOwn)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.ask(ME, sameSlot)).isInstanceOf(InvalidRequestException.class);
		assertThatThrownBy(() -> service.options(ME, null)).isInstanceOf(InvalidRequestException.class);
	}

	@Test
	@DisplayName("only the member who holds a published shift can ask, and not inside the 2 h notice")
	void notHeldOrTooSoon() {
		when(assignments.findBySlotIdAndStatus(mine.getSlotId(), Assignment.Status.CONFIRMED)).thenReturn(List.of());
		SwapAsk notHeld = ask();
		assertThatThrownBy(() -> service.ask(ME, notHeld)).isInstanceOf(ResponseStatusException.class);

		when(assignments.findBySlotIdAndStatus(mine.getSlotId(), Assignment.Status.CONFIRMED)).thenReturn(List.of(mine));
		SwapAsk notTheHolder = ask();
		assertThatThrownBy(() -> service.ask(COLLEAGUE, notTheHolder)).isInstanceOf(ResponseStatusException.class);

		Assignment soon = shift(ME, SlotRole.DRIVER, NOW.plus(Duration.ofMinutes(90)));
		UUID soonId = soon.getSlotId();
		when(assignments.findBySlotIdAndStatus(soonId, Assignment.Status.CONFIRMED)).thenReturn(List.of(soon));
		assertThatThrownBy(() -> service.options(ME, soonId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This shift starts in less than 2 hours. Use \"I can't come\" instead.")
				.extracting(refused -> ((SwapRefusal) refused).detail()).isEqualTo(RefusalDetail.tooSoon(Duration.ofMinutes(120)));
	}

	@Test
	@DisplayName("the other shift must be a colleague who has the function, and not asked twice")
	void functionAndDuplicate() {
		holdBoth();
		Member me = person(ME, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(assignments.findBySlotIdAndStatus(theirs.getSlotId(), Assignment.Status.CONFIRMED))
				.thenReturn(List.of(theirs));

		Assignment ownOther = shift(ME, SlotRole.DRIVER, NOW.plus(Duration.ofDays(2)));
		when(assignments.findBySlotIdAndStatus(ownOther.getSlotId(), Assignment.Status.CONFIRMED))
				.thenReturn(List.of(ownOther));
		SwapAsk ownShift = new SwapAsk(mine.getSlotId(), ownOther.getSlotId());
		assertThatThrownBy(() -> service.ask(ME, ownShift))
				.isInstanceOf(SwapRefusal.class).hasMessage("Choose a colleague's shift.");

		Member crew = person(COLLEAGUE, ServiceFunction.CREW_MEMBER);
		Assignment crewShift = shift(COLLEAGUE, SlotRole.CREW_MEMBER, NOW.plus(Duration.ofDays(2)));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(crew));
		when(assignments.findBySlotIdAndStatus(crewShift.getSlotId(), Assignment.Status.CONFIRMED))
				.thenReturn(List.of(crewShift));
		SwapAsk crewAsk = new SwapAsk(mine.getSlotId(), crewShift.getSlotId());
		assertThatThrownBy(() -> service.ask(ME, crewAsk))
				.isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be asked: you both need the function of the shift you would take.");

		Member driver = person(COLLEAGUE, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(driver));
		when(requests.existsByRequesterAssignmentIdAndColleagueAssignmentIdAndStatus(mine.getId(), theirs.getId(),
				SwapRequest.Status.PENDING)).thenReturn(true);
		SwapAsk duplicate = ask();
		assertThatThrownBy(() -> service.ask(ME, duplicate)).isInstanceOf(SwapRefusal.class)
				.hasMessage("You already asked this colleague to swap these shifts.");
	}

	@Test
	@DisplayName("asking notifies the colleague; declining tells the member who asked, once")
	void askAndDecline() {
		holdBoth();
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		when(assignments.findBySlotIdAndStatus(theirs.getSlotId(), Assignment.Status.CONFIRMED))
				.thenReturn(List.of(theirs));
		when(requests.existsByRequesterAssignmentIdAndColleagueAssignmentIdAndStatus(any(), any(), any()))
				.thenReturn(false);
		when(requests.save(any())).thenAnswer(call -> call.getArgument(0));

		SignedInMember signedIn = new SignedInMember(ME, AccessRole.MEMBER);
		SwapResponse created = http.ask(ask(), signedIn).getBody();
		assertThat(created.status()).isEqualTo(SwapRequest.Status.PENDING);
		assertThat(created.colleagueName()).isEqualTo("N-" + COLLEAGUE);
		verify(notifications).swapRequested(any(), any(), any(), any(), any(), any(), any(), any(), any(), any());

		when(requests.findById(created.id())).thenReturn(Optional.of(saved(created.id())));
		when(members.findByActiveTrue()).thenReturn(List.of(me, colleague));
		assertThat(http.decline(created.id(), new SignedInMember(COLLEAGUE, AccessRole.MEMBER)).status())
				.isEqualTo(SwapRequest.Status.DECLINED);
		verify(notifications).swapDeclined(any(), any(), any(), any(), any(), any(), any(), any(), any(), any());
		UUID createdId = created.id();
		assertThatThrownBy(() -> service.decline(COLLEAGUE, createdId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This request is already declined.");
	}

	@Test
	@DisplayName("only the two members see the request, and the list offers the matching future shift")
	void readAndOptions() {
		holdBoth();
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByActiveTrue()).thenReturn(List.of(me, colleague));
		SwapRequest pending = new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
		when(requests.findById(pending.getId())).thenReturn(Optional.of(pending));
		when(requests.findInvolving(ME)).thenReturn(List.of(pending));

		assertThat(http.one(pending.getId(), new SignedInMember(ME, AccessRole.MEMBER)).requesterName())
				.isEqualTo("N-" + ME);
		assertThat(http.mine(new SignedInMember(ME, AccessRole.MEMBER))).hasSize(1);
		UUID pendingId = pending.getId();
		UUID stranger = UUID.randomUUID();
		assertThatThrownBy(() -> service.get(stranger, pendingId)).isInstanceOf(ResponseStatusException.class);
		assertThatThrownBy(() -> service.decline(ME, pendingId)).isInstanceOf(ResponseStatusException.class);
		when(requests.findById(pendingId)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> service.get(ME, pendingId)).isInstanceOf(ResponseStatusException.class);

		Assignment started = shift(COLLEAGUE, SlotRole.DRIVER, NOW.minus(Duration.ofHours(1)));
		Assignment otherRole = shift(COLLEAGUE, SlotRole.CREW_CHIEF, NOW.plus(Duration.ofDays(3)));
		Assignment unknown = shift(UUID.randomUUID(), SlotRole.DRIVER, NOW.plus(Duration.ofDays(2)));
		when(assignments.findByStatusAndEndsAtAfter(Assignment.Status.CONFIRMED, NOW))
				.thenReturn(List.of(mine, theirs, started, otherRole, unknown));
		List<SwapOption> options = http.options(mine.getSlotId(), new SignedInMember(ME, AccessRole.MEMBER));
		assertThat(options).extracting(SwapOption::slotId).containsExactly(theirs.getSlotId());
		assertThat(options.getFirst().memberName()).isEqualTo("N-" + COLLEAGUE);
	}

	@Test
	@DisplayName("TC-SCRUM-69-01 accepting exchanges the two published holders and tells both members and the supervisor")
	void acceptExchangesHoldersAndTellsTheSupervisor() {
		Member me = person(ME, AccessRole.SUPERVISOR, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER);
		Member boss = person(BOSS, AccessRole.SUPERVISOR, ServiceFunction.CREW_CHIEF);
		Member admin = person(ADMIN, AccessRole.ADMIN, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		when(members.findByActiveTrue()).thenReturn(List.of(me, colleague, boss, admin));
		SwapRequest pending = pendingBetween(mine, theirs);
		bothEligible(pending);

		SwapResponse applied = http.accept(pending.getId(), new SignedInMember(COLLEAGUE, AccessRole.MEMBER));

		assertThat(applied.status()).isEqualTo(SwapRequest.Status.ACCEPTED);
		assertThat(mine.getMemberId()).isEqualTo(COLLEAGUE);
		assertThat(theirs.getMemberId()).isEqualTo(ME);
		ArgumentCaptor<UUID> told = ArgumentCaptor.forClass(UUID.class);
		verify(notifications, times(3)).swapApplied(told.capture(), any(), any(), any(), any(), any(), any(), any(), any(),
				any());
		assertThat(told.getAllValues()).containsExactlyInAnyOrder(ME, COLLEAGUE, BOSS);
	}

	@Test
	@DisplayName("TC-SCRUM-69-02 a colleague who is not a driver cannot take the only driver shift")
	void acceptRejectsAColleagueWhoIsNotADriver() {
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.CREW_MEMBER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		SwapRequest pending = new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
		UUID swapId = pending.getId();
		when(requests.findById(swapId)).thenReturn(Optional.of(pending));
		when(assignments.findById(mine.getId())).thenReturn(Optional.of(mine));
		when(assignments.findById(theirs.getId())).thenReturn(Optional.of(theirs));

		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be done: the Saturday piquete would have no driver.")
				.extracting(refused -> ((SwapRefusal) refused).detail()).isEqualTo(RefusalDetail.noDriver(DayOfWeek.SATURDAY));
		assertThat(mine.getMemberId()).isEqualTo(ME);
	}

	@Test
	@DisplayName("TC-SCRUM-79-04 a swap with no evaluation yet is accepted and not applied")
	void acceptWaitsWhenTheCheckIsPending() throws Exception {
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		when(members.findByActiveTrue()).thenReturn(List.of(me, colleague));
		SwapRequest pending = pendingBetween(mine, theirs);
		UUID swapId = pending.getId();

		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId))
				.isInstanceOf(SwapRefusals.SwapAwaiting.class);
		assertThat(pending.getStatus()).isEqualTo(SwapRequest.Status.PENDING);
		assertThat(pending.getAcceptedAt()).isNotNull();
		assertThat(mine.getMemberId()).isEqualTo(ME);
		assertThat(theirs.getMemberId()).isEqualTo(COLLEAGUE);
		verify(evaluations).request(pending, mine, theirs);
		SwapRefusals.SwapAwaiting awaiting = (SwapRefusals.SwapAwaiting) catchThrowable(
				() -> service.accept(COLLEAGUE, swapId));
		ResponseEntity<SwapResponse> response = new SwapRefusals().awaiting(awaiting);
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
		assertThat(response.getBody().status()).isEqualTo(SwapRequest.Status.PENDING);
		assertThat(SwapRequestService.class.getDeclaredMethod("accept", UUID.class, UUID.class)
				.getAnnotation(Transactional.class).noRollbackFor()).contains(SwapRefusals.SwapAwaiting.class);
	}

	@Test
	@DisplayName("TC-SCRUM-187-02 the evaluations of the members who leave the shifts neither apply nor refuse the swap")
	void acceptNeverUsesTheEvaluationsOfThoseWhoLeave() {
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		SwapRequest pending = pendingBetween(mine, theirs);
		UUID swapId = pending.getId();

		evaluated(mine, Assignment.ELIGIBLE);
		evaluated(theirs, Assignment.ELIGIBLE);
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusals.SwapAwaiting.class);
		assertThat(mine.getMemberId()).isEqualTo(ME);

		evaluated(mine, Assignment.INELIGIBLE);
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusals.SwapAwaiting.class);
		verify(evaluations, times(2)).request(pending, mine, theirs);
	}

	@Test
	@DisplayName("TC-SCRUM-79-02 a refused swap check stays unapplied, and two current checks apply the exchange")
	void swapChecksDecideWhetherTheExchangeHappens() {
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		when(members.findByActiveTrue()).thenReturn(List.of(me, colleague));
		SwapRequest pending = pendingBetween(mine, theirs);
		UUID swapId = pending.getId();
		SwapCheck refused = new SwapCheck(UUID.randomUUID(), swapId, COLLEAGUE, mine.getSlotId());
		refused.evaluated(Assignment.INELIGIBLE, List.of("RN06"), "REGRAS_V1", NOW.plusSeconds(1), UUID.randomUUID());
		when(swapChecks.findBySwapRequestId(swapId)).thenReturn(List.of(refused));
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("Unavailable then.");
		assertThat(mine.getMemberId()).isEqualTo(ME);
		// Told to either member who opens the request, once the colleague accepted (SCRUM-187 AC1)
		assertThat(service.get(ME, swapId).refusal()).isNull();
		pending.markColleagueAccepted(NOW);
		assertThat(service.get(ME, swapId).refusal()).isEqualTo("Your colleague can't take this shift.");
		// The code says no more than the sentence (T-08)
		assertThat(service.get(ME, swapId).refusalDetail()).isEqualTo(RefusalDetail.of("colleague_refused"));
		assertThat(service.get(COLLEAGUE, swapId).refusalDetail()).isEqualTo(RefusalDetail.rules(List.of("RN06")));
		assertThat(service.get(COLLEAGUE, swapId).refusal()).isEqualTo("Unavailable then.");

		bothEligible(pending);
		SwapResponse applied = service.accept(COLLEAGUE, pending.getId());
		assertThat(applied.status()).isEqualTo(SwapRequest.Status.ACCEPTED);
		assertThat(applied.refusal()).isNull();
		assertThat(mine.getMemberId()).isEqualTo(COLLEAGUE);
		assertThat(theirs.getMemberId()).isEqualTo(ME);
	}

	@Test
	@DisplayName("the exchange after both checks are eligible does nothing unless the colleague already agreed")
	void applyWhenEligibleNeedsBothFreshChecks() {
		UUID missing = UUID.randomUUID();
		when(requests.findById(missing)).thenReturn(Optional.empty());
		SwapRequest pending = pendingBetween(mine, theirs);
		service.applyWhenEligible(missing);
		service.applyWhenEligible(pending.getId());
		pending.decline(NOW);
		service.applyWhenEligible(pending.getId());
		assertThat(mine.getMemberId()).isEqualTo(ME);

		SwapRequest agreed = pendingBetween(mine, theirs);
		agreed.markColleagueAccepted(NOW);
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER);
		Member noLongerDriver = person(COLLEAGUE, ServiceFunction.CREW_MEMBER);
		when(members.findByActiveTrue()).thenReturn(List.of(me, colleague));
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		service.applyWhenEligible(agreed.getId());
		assertThat(agreed.getStatus()).isEqualTo(SwapRequest.Status.PENDING);

		bothEligible(agreed);
		when(assignments.findById(mine.getId())).thenReturn(Optional.empty());
		when(assignments.findById(theirs.getId())).thenReturn(Optional.empty());
		service.applyWhenEligible(agreed.getId());
		when(assignments.findById(mine.getId())).thenReturn(Optional.of(mine));
		when(assignments.findById(theirs.getId())).thenReturn(Optional.of(theirs));
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.empty());
		service.applyWhenEligible(agreed.getId());
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(noLongerDriver));
		service.applyWhenEligible(agreed.getId());
		assertThat(agreed.getStatus()).isEqualTo(SwapRequest.Status.PENDING);

		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		service.applyWhenEligible(agreed.getId());
		assertThat(agreed.getStatus()).isEqualTo(SwapRequest.Status.ACCEPTED);
		assertThat(mine.getMemberId()).isEqualTo(COLLEAGUE);
	}

	@Test
	@DisplayName("TC-SCRUM-69-02 any other missing function is refused, and the holders stay")
	void acceptRejectsWhenEitherLacksTheFunctionTheyWouldTake() {
		Assignment chiefShift = shift(COLLEAGUE, SlotRole.CREW_CHIEF, NOW.plus(Duration.ofDays(1)));
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER, ServiceFunction.CREW_CHIEF);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		SwapRequest pending = pendingBetween(mine, chiefShift);
		UUID swapId = pending.getId();

		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be asked: you both need the function of the shift you would take.");
		assertThat(mine.getMemberId()).isEqualTo(ME);
		assertThat(chiefShift.getMemberId()).isEqualTo(COLLEAGUE);
	}

	@Test
	@DisplayName("accept is only for the colleague, and only while the request is still pending")
	void acceptOnlyWhilePending() {
		UUID missing = UUID.randomUUID();
		when(requests.findById(missing)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> service.accept(COLLEAGUE, missing)).isInstanceOf(ResponseStatusException.class)
				.extracting(exception -> ((ResponseStatusException) exception).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

		SwapRequest pending = new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
		UUID swapId = pending.getId();
		when(requests.findById(swapId)).thenReturn(Optional.of(pending));
		assertThatThrownBy(() -> service.accept(ME, swapId)).isInstanceOf(ResponseStatusException.class)
				.extracting(exception -> ((ResponseStatusException) exception).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

		pending.decline(NOW);
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This request is already closed.");
		assertThat(pending.accept(NOW)).isFalse();
		assertThat(mine.getMemberId()).isEqualTo(ME);
	}

	@Test
	@DisplayName("accept does nothing when a published shift is gone or no longer held by the same person")
	void acceptRejectsWhenTheShiftsChanged() {
		SwapRequest pending = new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
		UUID swapId = pending.getId();
		when(requests.findById(swapId)).thenReturn(Optional.of(pending));
		when(assignments.findById(mine.getId())).thenReturn(Optional.empty());
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(ResponseStatusException.class);

		when(assignments.findById(mine.getId())).thenReturn(Optional.of(mine));
		when(assignments.findById(theirs.getId())).thenReturn(Optional.of(theirs));
		mine.cancel();
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be done: the shifts have changed.")
				.extracting(refused -> ((SwapRefusal) refused).detail()).isEqualTo(RefusalDetail.of("shifts_changed"));

		mine.confirm(NOW);
		theirs.cancel();
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be done: the shifts have changed.");

		theirs.confirm(NOW);
		mine.giveTo(UUID.randomUUID());
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be done: the shifts have changed.");

		mine.giveTo(ME);
		theirs.giveTo(UUID.randomUUID());
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("This swap can't be done: the shifts have changed.");
		theirs.giveTo(COLLEAGUE);

		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(ResponseStatusException.class);

		Member requester = person(ME, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(requester));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(ResponseStatusException.class);
		assertThat(mine.getMemberId()).isEqualTo(ME);
	}

	@Test
	@DisplayName("TC-SCRUM-187-05 each member reads only why they can't take the shift, never the colleague's reason")
	void aMemberNeverReadsTheColleaguesReason() {
		SwapRequest swap = agreed();
		UUID swapId = swap.getId();
		when(requests.findInvolving(any())).thenReturn(List.of(swap));
		SwapCheck requesterAway = checkOf(swap, ME, Assignment.INELIGIBLE, "RN06");
		SwapCheck colleagueWithoutTas = checkOf(swap, COLLEAGUE, Assignment.INELIGIBLE, "RN01");
		String requesterReason = RuleReasons.text(List.of("RN06"));
		String colleagueReason = RuleReasons.text(List.of("RN01"));
		String other = "Your colleague can't take this shift.";

		when(swapChecks.findBySwapRequestId(swapId))
				.thenReturn(List.of(requesterAway, checkOf(swap, COLLEAGUE, Assignment.ELIGIBLE)));
		assertRefusal(swap, ME, requesterReason);
		assertRefusal(swap, COLLEAGUE, other);
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class).hasMessage(other);

		when(swapChecks.findBySwapRequestId(swapId))
				.thenReturn(List.of(checkOf(swap, ME, Assignment.ELIGIBLE), colleagueWithoutTas));
		assertRefusal(swap, ME, other);
		assertRefusal(swap, COLLEAGUE, colleagueReason);
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage(colleagueReason);

		when(swapChecks.findBySwapRequestId(swapId)).thenReturn(List.of(requesterAway, colleagueWithoutTas));
		assertRefusal(swap, ME, requesterReason);
		assertRefusal(swap, COLLEAGUE, colleagueReason);
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage(colleagueReason);
	}

	@Test
	@DisplayName("TC-SCRUM-187-07 a check the worker could not make is no refusal: only accepting asks again")
	void aFailedCheckIsAskedAgainOnAccept() {
		SwapRequest swap = agreed();
		UUID swapId = swap.getId();
		SwapCheck failed = new SwapCheck(UUID.randomUUID(), swapId, COLLEAGUE, mine.getSlotId());
		failed.failed(NOW);
		when(swapChecks.findBySwapRequestId(swapId))
				.thenReturn(List.of(checkOf(swap, ME, Assignment.ELIGIBLE), failed));

		for (UUID reader : List.of(ME, COLLEAGUE)) {
			assertThat(service.get(reader, swapId).refusal()).isNull();
			assertThat(service.get(reader, swapId).checkFailed()).isTrue();
		}
		service.applyWhenEligible(swapId);
		verify(evaluations, never()).retryFailed(any(), any(), any());
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusals.SwapAwaiting.class);
		verify(evaluations).retryFailed(swap, mine, theirs);
		assertThat(mine.getMemberId()).isEqualTo(ME);

		// The rules refuse the other one: that wins, and nothing is asked again
		when(swapChecks.findBySwapRequestId(swapId))
				.thenReturn(List.of(checkOf(swap, ME, Assignment.INELIGIBLE, "RN06"), failed));
		assertThat(service.get(ME, swapId).refusal()).isEqualTo("Unavailable then.");
		assertThat(service.get(ME, swapId).checkFailed()).isFalse();
		assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
				.hasMessage("Your colleague can't take this shift.");
		verify(evaluations, times(1)).retryFailed(any(), any(), any());
	}

	@Test
	@DisplayName("TC-SCRUM-187-06 from the minute one of the shifts starts, accepting is refused and nothing is applied")
	void aShiftThatStartedIsNotSwapped() {
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER);
		lenient().when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		lenient().when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		when(members.findByActiveTrue()).thenReturn(List.of(me, colleague));
		Assignment startsNow = shift(ME, SlotRole.DRIVER, NOW);
		Assignment theirsStartsNow = shift(COLLEAGUE, SlotRole.DRIVER, NOW);
		for (SwapRequest swap : List.of(pendingBetween(startsNow, theirs), pendingBetween(mine, theirsStartsNow))) {
			UUID swapId = swap.getId();
			assertThatThrownBy(() -> service.accept(COLLEAGUE, swapId)).isInstanceOf(SwapRefusal.class)
					.hasMessage("This swap can't be done: one of the shifts has already started.")
					.hasFieldOrPropertyWithValue("code", "already_closed");
			swap.markColleagueAccepted(NOW.minusSeconds(60));
			lenient().when(swapChecks.findBySwapRequestId(swapId)).thenReturn(eligibleChecks(swap));
			service.applyWhenEligible(swapId);
			assertThat(swap.getStatus()).isEqualTo(SwapRequest.Status.PENDING);
		}
		assertThat(startsNow.getMemberId()).isEqualTo(ME);
		assertThat(theirsStartsNow.getMemberId()).isEqualTo(COLLEAGUE);

		// One second before both start, it is still swapped
		SwapRequest inTime = pendingBetween(shift(ME, SlotRole.DRIVER, NOW.plusSeconds(1)),
				shift(COLLEAGUE, SlotRole.DRIVER, NOW.plusSeconds(1)));
		inTime.markColleagueAccepted(NOW);
		bothEligible(inTime);
		service.applyWhenEligible(inTime.getId());
		assertThat(inTime.getStatus()).isEqualTo(SwapRequest.Status.ACCEPTED);
	}

	@Test
	@DisplayName("a refusal is the JSON error the app shows, with the code")
	void refusalBody() {
		var response = new SwapRefusals().refused(
				new SwapRefusal("requesterSlotId", "too_soon",
						"This shift starts in less than 2 hours. Use \"I can't come\" instead."),
				new MockHttpServletRequest("POST", "/api/v1/swaps"));
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
		assertThat(response.getBody()).containsEntry("message",
				"This shift starts in less than 2 hours. Use \"I can't come\" instead.");
	}

	private void assertRefusal(SwapRequest swap, UUID reader, String text) {
		assertThat(service.get(reader, swap.getId()).refusal()).isEqualTo(text);
		assertThat(service.involving(reader)).extracting(SwapResponse::refusal).containsExactly(text);
	}

	/** A swap the colleague already accepted, between two drivers. */
	private SwapRequest agreed() {
		Member me = person(ME, ServiceFunction.DRIVER);
		Member colleague = person(COLLEAGUE, ServiceFunction.DRIVER);
		when(members.findByIdAndActiveTrue(ME)).thenReturn(Optional.of(me));
		when(members.findByIdAndActiveTrue(COLLEAGUE)).thenReturn(Optional.of(colleague));
		when(members.findByActiveTrue()).thenReturn(List.of(me, colleague));
		SwapRequest swap = pendingBetween(mine, theirs);
		swap.markColleagueAccepted(NOW);
		return swap;
	}

	private SwapCheck checkOf(SwapRequest swap, UUID memberId, String result, String... rules) {
		SwapCheck check = new SwapCheck(UUID.randomUUID(), swap.getId(), memberId,
				memberId.equals(ME) ? theirs.getSlotId() : mine.getSlotId());
		check.evaluated(result, List.of(rules), "REGRAS_V1", NOW.plusSeconds(1), UUID.randomUUID());
		return check;
	}

	private void holdBoth() {
		when(assignments.findBySlotIdAndStatus(mine.getSlotId(), Assignment.Status.CONFIRMED)).thenReturn(List.of(mine));
	}

	private SwapAsk ask() {
		return new SwapAsk(mine.getSlotId(), theirs.getSlotId());
	}

	private SwapRequest saved(UUID id) {
		return new SwapRequest(id, mine, theirs, "2026-W49", NOW);
	}

	private SwapRequest pendingBetween(Assignment requesterShift, Assignment colleagueShift) {
		SwapRequest pending = new SwapRequest(UUID.randomUUID(), requesterShift, colleagueShift, "2026-W49", NOW);
		when(requests.findById(pending.getId())).thenReturn(Optional.of(pending));
		when(assignments.findById(requesterShift.getId())).thenReturn(Optional.of(requesterShift));
		when(assignments.findById(colleagueShift.getId())).thenReturn(Optional.of(colleagueShift));
		return pending;
	}

	private static Assignment shift(UUID memberId, SlotRole role, Instant start) {
		Assignment assignment = new Assignment(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
				UUID.randomUUID(), memberId, role, start, start.plus(Duration.ofHours(12)), start);
		assignment.confirm(start);
		return assignment;
	}

	private static void evaluated(Assignment assignment, String result) {
		assignment.evaluated(result, List.of(), "REGRAS_V1", assignment.getChangedAt().plusSeconds(1), UUID.randomUUID());
	}

	// Each member may take the other's shift
	private void bothEligible(SwapRequest request) {
		when(swapChecks.findBySwapRequestId(request.getId())).thenReturn(eligibleChecks(request));
	}

	private List<SwapCheck> eligibleChecks(SwapRequest request) {
		SwapCheck requesterSide = new SwapCheck(UUID.randomUUID(), request.getId(), ME, theirs.getSlotId());
		SwapCheck colleagueSide = new SwapCheck(UUID.randomUUID(), request.getId(), COLLEAGUE, mine.getSlotId());
		requesterSide.evaluated(Assignment.ELIGIBLE, List.of(), "REGRAS_V1", NOW.plusSeconds(1), UUID.randomUUID());
		colleagueSide.evaluated(Assignment.ELIGIBLE, List.of(), "REGRAS_V1", NOW.plusSeconds(1), UUID.randomUUID());
		return List.of(requesterSide, colleagueSide);
	}

	private static Member person(UUID id, ServiceFunction... functions) {
		Member member = org.mockito.Mockito.mock(Member.class);
		lenient().when(member.getId()).thenReturn(id);
		lenient().when(member.getFullName()).thenReturn("N-" + id);
		lenient().when(member.getFunctions()).thenReturn(Set.copyOf(EnumSet.copyOf(List.of(functions))));
		return member;
	}

	private static Member person(UUID id, AccessRole role, ServiceFunction... functions) {
		Member member = person(id, functions);
		lenient().when(member.getAccessRole()).thenReturn(role);
		return member;
	}
}
