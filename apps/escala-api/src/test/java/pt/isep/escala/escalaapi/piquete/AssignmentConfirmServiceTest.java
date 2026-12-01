package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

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
import pt.isep.escala.escalaapi.piquete.AssignmentConfirmService.Blocked;
import pt.isep.escala.escalaapi.piquete.AssignmentConfirmService.Confirmed;

/** Confirming an assignment only with a current eligible evaluation (SCRUM-79). */
@ExtendWith(MockitoExtension.class)
class AssignmentConfirmServiceTest {

	private static final Instant NOW = Instant.parse("2026-12-01T10:00:00Z");

	private static final UUID SUPERVISOR = UUID.randomUUID();

	@Mock
	AssignmentRepository assignments;

	@Mock
	AssignmentConfirmationRepository confirmations;

	private AssignmentConfirmService service;

	private Assignment assignment;

	@BeforeEach
	void setUp() {
		service = new AssignmentConfirmService(assignments, confirmations, Clock.fixed(NOW, ZoneOffset.UTC));
		assignment = new Assignment(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
				UUID.randomUUID(), SlotRole.DRIVER, NOW.plus(Duration.ofDays(4)), NOW.plus(Duration.ofDays(4)).plus(Duration.ofHours(12)),
				NOW);
	}

	@Test
	@DisplayName("TC-SCRUM-79-01 a pending evaluation is not confirmed")
	void pendingIsNotConfirmed() {
		when(assignments.findById(assignment.getId())).thenReturn(Optional.of(assignment));

		assertThatThrownBy(() -> service.confirm(SUPERVISOR, assignment.getId())).isInstanceOf(Blocked.class)
				.hasMessage("Check pending");
		assertThat(assignment.getStatus()).isEqualTo(Assignment.Status.PROPOSED);
	}

	@Test
	@DisplayName("TC-SCRUM-79-02 an ineligible evaluation is refused with the rule template")
	void ineligibleShowsTheRule() {
		assignment.evaluated(Assignment.INELIGIBLE, List.of("RN06"), "REGRAS_V1", NOW.plusSeconds(1), UUID.randomUUID());
		when(assignments.findById(assignment.getId())).thenReturn(Optional.of(assignment));

		assertThatThrownBy(() -> service.confirm(SUPERVISOR, assignment.getId())).isInstanceOf(Blocked.class)
				.hasMessage("Unavailable then.");
		assertThat(assignment.getStatus()).isEqualTo(Assignment.Status.PROPOSED);
	}

	@Test
	@DisplayName("TC-SCRUM-79-03 a current eligible evaluation confirms and stores the evaluation")
	void eligibleConfirmsAndAudits() {
		UUID evaluation = UUID.randomUUID();
		assignment.evaluated(Assignment.ELIGIBLE, List.of(), "REGRAS_V1", NOW.plusSeconds(1), evaluation);
		when(assignments.findById(assignment.getId())).thenReturn(Optional.of(assignment));
		when(confirmations.save(any())).thenAnswer(call -> call.getArgument(0));

		Confirmed confirmed = service.confirm(SUPERVISOR, assignment.getId());

		assertThat(assignment.getStatus()).isEqualTo(Assignment.Status.CONFIRMED);
		assertThat(confirmed.evaluationId()).isEqualTo(evaluation);
		assertThat(confirmed.engineVersion()).isEqualTo("REGRAS_V1");
		verify(confirmations).save(any());
	}

	@Test
	@DisplayName("TC-SCRUM-79-05 an evaluation that is not newer than the assignment is outdated")
	void olderEvaluationIsOutdated() {
		assignment.evaluated(Assignment.ELIGIBLE, List.of(), "REGRAS_V1", NOW, UUID.randomUUID());
		assertThat(assignment.evaluated(Assignment.INELIGIBLE, List.of("RN01"), "REGRAS_V1", NOW.minusSeconds(1),
				UUID.randomUUID())).isFalse();
		assertThat(assignment.getResult()).isEqualTo(Assignment.ELIGIBLE);
		when(assignments.findById(assignment.getId())).thenReturn(Optional.of(assignment));

		assertThatThrownBy(() -> service.confirm(SUPERVISOR, assignment.getId())).isInstanceOf(Blocked.class)
				.hasMessage("This check is outdated.");
		assertThat(assignment.getStatus()).isEqualTo(Assignment.Status.PROPOSED);
	}
}
