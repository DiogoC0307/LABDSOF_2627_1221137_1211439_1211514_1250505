package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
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
			new HourLimits.ByServiceType(10, 8));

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

	private SwapChecksService service;

	@BeforeEach
	void setUp() {
		service = new SwapChecksService(checks, assignments, slots, outbox,
				new AvaliacaoPedidaFactory(new ObjectMapper(), () -> LIMITS), unavailabilities, metrics, Clock.fixed(NOW, ZoneOffset.UTC), swaps);
	}

	@Test
	void queuesTwoSwapChecksAndIgnoresASecondRequest() {
		UUID requester = UUID.randomUUID();
		UUID colleague = UUID.randomUUID();
		Assignment mine = shift(requester);
		Assignment theirs = shift(colleague);
		SwapRequest request = new SwapRequest(UUID.randomUUID(), mine, theirs, "2026-W49", NOW);
		when(checks.existsBySwapRequestId(request.getId())).thenReturn(false, true);
		when(checks.save(any())).thenAnswer(call -> call.getArgument(0));
		when(outbox.save(any())).thenAnswer(call -> call.getArgument(0));
		when(swaps.member(any())).thenReturn(member);
		when(member.getId()).thenReturn(requester);
		when(member.isActive()).thenReturn(true);
		when(member.getRosterStatus()).thenReturn(RosterStatus.ACTIVE_ROSTER);
		when(member.isWithinAgeLimit()).thenReturn(true);
		when(member.getCertifications()).thenReturn(List.of());
		when(member.getLicences()).thenReturn(List.of());
		when(member.getServiceType()).thenReturn(ServiceType.PROFESSIONAL);
		when(unavailabilities.overlapping(any(), any(), any())).thenReturn(List.of());
		when(assignments.findByMemberIdAndStatusAndStartsAtBeforeAndEndsAtAfter(any(), any(), any(), any()))
				.thenReturn(List.of());

		service.request(request, mine, theirs);
		service.request(request, mine, theirs);

		ArgumentCaptor<OutboxEvent> saved = ArgumentCaptor.forClass(OutboxEvent.class);
		verify(outbox, times(2)).save(saved.capture());
		assertThat(saved.getAllValues()).allSatisfy(event -> assertThat(event.getPayload()).contains("\"purpose\":\"SWAP\""));
		verify(checks, times(2)).save(any());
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
		assertThat(check.isRefused()).isTrue();
	}

	private static Assignment shift(UUID memberId) {
		return new Assignment(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), memberId,
				SlotRole.DRIVER, NOW.plusSeconds(3600), NOW.plusSeconds(7200), NOW);
	}
}
