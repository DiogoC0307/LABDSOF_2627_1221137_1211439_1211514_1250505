package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.RosterStatus;
import pt.isep.escala.escalaapi.member.ServiceType;
import pt.isep.escala.escalaapi.limits.HourLimits;
import pt.isep.escala.escalaapi.metrics.EvaluationMetrics;
import pt.isep.escala.escalaapi.outbox.OutboxEvent;
import pt.isep.escala.escalaapi.outbox.OutboxEventRepository;
import pt.isep.escala.escalaapi.unavailability.UnavailabilityPeriods;
import tools.jackson.databind.ObjectMapper;

/** The two AvaliacaoPedida events of a swap, and an older answer that is ignored (SCRUM-79). */
@ExtendWith(MockitoExtension.class)
class SwapChecksServiceTest {

	private static final Instant NOW = Instant.parse("2026-12-01T10:00:00Z");

	private static final HourLimits LIMITS = new HourLimits(new HourLimits.ByServiceType(40, 24),
			new HourLimits.ByServiceType(10, 8), new HourLimits.MinimumRest(11, 11, 24, 48, 72), new HourLimits.VolunteerShift(12));

	@Mock
	SwapCheckRepository checks;

	@Mock
	AssignmentRepository assignments;

	@Mock
	SlotRepository slots;

	@Mock
	OutboxEventRepository outbox;

	@Mock
	UnavailabilityPeriods unavailabilities;

	@Mock
	EvaluationMetrics metrics;

	@Mock
	SwapRequestService swaps;

	@Mock
	Member member;

	private HourLimits limits = LIMITS;

	private SwapChecksService service;

	@BeforeEach
	void setUp() {
		service = new SwapChecksService(checks, assignments, slots, outbox,
				new AvaliacaoPedidaFactory(new ObjectMapper(), () -> limits, (member, from, to) -> new TreeMap<>()), unavailabilities, metrics, Clock.fixed(NOW, ZoneOffset.UTC), swaps);
	}

	@Test
	void queuesTwoSwapChecksAndAsksAgainOnlyForTheMemberWhoChanged() {
		UUID requester = UUID.randomUUID();
		UUID colleague = UUID.randomUUID();
		Assignment mine = shift(requester);
		Assignment theirs = shift(colleague);
		SwapRequest request = new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
		List<SwapCheck> stored = new ArrayList<>();
		when(checks.findBySwapRequestId(request.getId())).thenAnswer(call -> List.copyOf(stored));
		when(checks.save(any())).thenAnswer(call -> {
			stored.add(call.getArgument(0));
			return call.getArgument(0);
		});
		when(outbox.save(any())).thenAnswer(call -> call.getArgument(0));
		when(swaps.member(any())).thenReturn(member);
		when(member.getId()).thenReturn(requester);
		when(member.isActive()).thenReturn(true);
		when(member.getRosterStatus()).thenReturn(RosterStatus.ACTIVE_ROSTER);
		when(member.isWithinAgeLimit()).thenReturn(true);
		when(member.getCertifications()).thenReturn(List.of());
		when(member.getLicences()).thenReturn(List.of());
		when(member.getServiceType()).thenReturn(ServiceType.PROFESSIONAL);
		UnavailabilityPeriods.Period first = new UnavailabilityPeriods.Period(NOW, NOW.plusSeconds(60));
		UnavailabilityPeriods.Period second = new UnavailabilityPeriods.Period(NOW.plusSeconds(90), NOW.plusSeconds(120));
		when(unavailabilities.overlapping(any(), any(), any())).thenReturn(List.of(first, second));
		when(assignments.confirmedNear(any(), any(), any()))
				.thenReturn(List.of());

		service.request(request, mine, theirs);
		service.request(request, mine, theirs);

		ArgumentCaptor<OutboxEvent> saved = ArgumentCaptor.forClass(OutboxEvent.class);
		verify(outbox, times(2)).save(saved.capture());
		assertThat(saved.getAllValues()).allSatisfy(event -> assertThat(event.getPayload()).contains("\"purpose\":\"SWAP\""));
		verify(checks, times(2)).save(any());

		// The same periods in another order are the same facts
		when(unavailabilities.overlapping(any(), any(), any())).thenReturn(List.of(second, first));
		service.request(request, mine, theirs);
		verify(outbox, times(2)).save(any());

		// TC-SCRUM-187-03: the colleague changed. Their check is replaced and the requester's is kept
		SwapCheck ofColleague = stored.get(0);
		when(unavailabilities.overlapping(eq(colleague), any(), any())).thenReturn(List.of(first));
		service.request(request, mine, theirs);
		verify(outbox, times(3)).save(any());
		verify(checks).deleteAll(List.of(ofColleague));
		assertThat(stored.get(2).getId()).isNotEqualTo(ofColleague.getId());
	}

	@Test
	@DisplayName("TC-SCRUM-187-07 a failed check is asked again with its own id and a new event, and an old answer stays ignored")
	void aFailedCheckIsAskedAgainWithTheSameId() {
		Assignment mine = shift(UUID.randomUUID());
		Assignment theirs = shift(UUID.randomUUID());
		SwapRequest request = new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
		List<SwapCheck> stored = new ArrayList<>();
		when(checks.findBySwapRequestId(request.getId())).thenAnswer(call -> List.copyOf(stored));
		when(checks.save(any())).thenAnswer(call -> {
			stored.add(call.getArgument(0));
			return call.getArgument(0);
		});
		when(swaps.member(any())).thenReturn(member);
		when(member.getId()).thenReturn(UUID.randomUUID());
		when(member.getCertifications()).thenReturn(List.of());
		when(member.getLicences()).thenReturn(List.of());
		when(member.getServiceType()).thenReturn(ServiceType.PROFESSIONAL);
		service.request(request, mine, theirs);
		SwapCheck failed = stored.get(0);
		when(checks.findById(failed.getId())).thenReturn(Optional.of(failed));
		service.onEvaluated(failed.getId(), "FAILED", List.of(), "REGRAS_V1", NOW, UUID.randomUUID());

		// The same facts asked again do not retry by themselves
		service.request(request, mine, theirs);
		verify(outbox, times(2)).save(any());
		service.retryFailed(request, mine, theirs);
		service.retryFailed(request, mine, theirs);

		ArgumentCaptor<OutboxEvent> saved = ArgumentCaptor.forClass(OutboxEvent.class);
		verify(outbox, times(3)).save(saved.capture());
		assertThat(saved.getAllValues()).extracting(OutboxEvent::getId).doesNotHaveDuplicates();
		assertThat(saved.getAllValues().get(2).getPayload()).contains("\"assignmentId\":\"" + failed.getId() + "\"");
		assertThat(stored).hasSize(2);
		assertThat(failed.isPending()).isTrue();

		service.onEvaluated(failed.getId(), "FAILED", List.of(), "REGRAS_V1", NOW, UUID.randomUUID());
		assertThat(failed.isPending()).isTrue();
		service.onEvaluated(failed.getId(), "ELIGIBLE", List.of(), "REGRAS_V1", NOW.plusSeconds(5), UUID.randomUUID());
		assertThat(failed.isFreshEligible(NOW)).isTrue();
	}

	private static List<HourLimits> aChangedLimit() {
		return List.of(
				new HourLimits(new HourLimits.ByServiceType(40, 20), LIMITS.extraHours(), LIMITS.minimumRest(),
						LIMITS.volunteerShift()),
				new HourLimits(LIMITS.weeklyHours(), LIMITS.extraHours(), new HourLimits.MinimumRest(12, 11, 24, 48, 72),
						LIMITS.volunteerShift()),
				new HourLimits(LIMITS.weeklyHours(), LIMITS.extraHours(), LIMITS.minimumRest(),
						new HourLimits.VolunteerShift(10)));
	}

	@ParameterizedTest
	@MethodSource("aChangedLimit")
	@DisplayName("TC-SCRUM-177-06, TC-SCRUM-203-02, 07 the same limits ask nothing more, and a changed hour limit, minimum rest or volunteer shift limit asks for both members again")
	void aChangedLimitAsksAgain(HourLimits changed) {
		Assignment mine = shift(UUID.randomUUID());
		Assignment theirs = shift(UUID.randomUUID());
		SwapRequest request = new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
		List<SwapCheck> stored = new ArrayList<>();
		when(checks.findBySwapRequestId(request.getId())).thenAnswer(call -> List.copyOf(stored));
		when(checks.save(any())).thenAnswer(call -> {
			stored.add(call.getArgument(0));
			return call.getArgument(0);
		});
		when(swaps.member(any())).thenReturn(member);
		when(member.getId()).thenReturn(UUID.randomUUID());
		when(member.getCertifications()).thenReturn(List.of());
		when(member.getLicences()).thenReturn(List.of());
		when(member.getServiceType()).thenReturn(ServiceType.VOLUNTEER);
		service.request(request, mine, theirs);
		service.request(request, mine, theirs);
		verify(outbox, times(2)).save(any());
		List<SwapCheck> old = List.copyOf(stored);

		limits = changed;
		service.request(request, mine, theirs);

		verify(outbox, times(4)).save(any());
		verify(checks).deleteAll(old);
		assertThat(stored).extracting(SwapCheck::getId).doesNotHaveDuplicates().hasSize(4);
	}

	@Test
	void takingASlotThatRequiresTasAsksTheWorkerForIt() {
		Assignment mine = shift(UUID.randomUUID());
		Assignment theirs = shift(UUID.randomUUID());
		SwapRequest request = new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
		when(slots.findById(mine.getSlotId())).thenReturn(Optional.of(new Slot(mine.getSlotId(),
				new SlotGroup(SlotRole.DRIVER, true), SlotStatus.FILLED, UUID.randomUUID(), NOW.plusSeconds(3600))));
		when(checks.save(any())).thenAnswer(call -> call.getArgument(0));
		when(outbox.save(any())).thenAnswer(call -> call.getArgument(0));
		when(swaps.member(any())).thenReturn(member);
		when(member.getId()).thenReturn(UUID.randomUUID());
		when(member.getCertifications()).thenReturn(List.of());
		when(member.getLicences()).thenReturn(List.of());
		when(member.getServiceType()).thenReturn(ServiceType.PROFESSIONAL);

		service.request(request, mine, theirs);

		ArgumentCaptor<OutboxEvent> saved = ArgumentCaptor.forClass(OutboxEvent.class);
		verify(outbox, times(2)).save(saved.capture());
		// The colleague takes the requester's slot, which requires TAS; the requester takes one that requires none
		assertThat(saved.getAllValues().get(0).getPayload()).contains("\"requiredCertification\":\"TAS\"");
		assertThat(saved.getAllValues().get(1).getPayload()).contains("\"requiredCertification\":null");
	}

	@Test
	void anOlderAnswerIsIgnoredAndACurrentOneAsksToApply() {
		UUID checkId = UUID.randomUUID();
		UUID swapId = UUID.randomUUID();
		SwapCheck check = new SwapCheck(checkId, swapId, UUID.randomUUID(), UUID.randomUUID());
		when(checks.findById(checkId)).thenReturn(Optional.of(check));

		assertThat(service.onEvaluated(checkId, "ELIGIBLE", List.of(), "REGRAS_V1", NOW.plusSeconds(2), UUID.randomUUID()))
				.isTrue();
		assertThat(service.onEvaluated(checkId, "INELIGIBLE", List.of("RN01"), "REGRAS_V1", NOW, UUID.randomUUID()))
				.isTrue();
		assertThat(service.onEvaluated(UUID.randomUUID(), "ELIGIBLE", List.of(), "REGRAS_V1", NOW, UUID.randomUUID()))
				.isFalse();

		verify(swaps, times(1)).applyWhenEligible(swapId);
		assertThat(check.isRefused()).isFalse();
		assertThat(check.isFreshEligible(NOW)).isTrue();
	}

	@Test
	void aFailedCheckIsRecorded() {
		UUID checkId = UUID.randomUUID();
		UUID swapId = UUID.randomUUID();
		SwapCheck check = new SwapCheck(checkId, swapId, UUID.randomUUID(), UUID.randomUUID());
		when(checks.findById(checkId)).thenReturn(Optional.of(check));

		assertThat(service.onEvaluated(checkId, "FAILED", List.of(), "REGRAS_V1", NOW, UUID.randomUUID())).isTrue();
		assertThat(service.onEvaluated(checkId, "FAILED", List.of(), "REGRAS_V1", NOW.minusSeconds(1), UUID.randomUUID()))
				.isTrue();

		verify(swaps, times(1)).applyWhenEligible(swapId);
		verify(swaps, never()).applyWhenEligible(checkId);
		assertThat(check.isFailed()).isTrue();
		assertThat(check.isRefused()).isFalse();
	}

	private static Assignment shift(UUID memberId) {
		return new Assignment(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), memberId,
				SlotRole.DRIVER, NOW.plusSeconds(3600), NOW.plusSeconds(7200), NOW);
	}
}
