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
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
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
		UUID id = assignment.getId();
		when(assignments.findById(id)).thenReturn(Optional.of(assignment));

		assertThatThrownBy(() -> service.confirm(SUPERVISOR, id)).isInstanceOf(Blocked.class)
				.hasMessage("Check pending");
		assertThat(assignment.getStatus()).isEqualTo(Assignment.Status.PROPOSED);
	}

	@Test
	@DisplayName("TC-SCRUM-79-02 an ineligible evaluation is refused with the rule template")
	void ineligibleShowsTheRule() {
		UUID id = assignment.getId();
		assignment.evaluated(Assignment.INELIGIBLE, List.of("RN06"), "REGRAS_V1", NOW.plusSeconds(1), UUID.randomUUID());
		when(assignments.findById(id)).thenReturn(Optional.of(assignment));

		assertThatThrownBy(() -> service.confirm(SUPERVISOR, id)).isInstanceOf(Blocked.class)
				.hasMessage("Unavailable then.");
		assertThat(assignment.getStatus()).isEqualTo(Assignment.Status.PROPOSED);
	}

	@Test
	@DisplayName("TC-SCRUM-79-02 RN01, RN05 and RN06 are shown from the rule template, and a failed check too")
	void everyRuleAndAFailedCheckAreRefused() {
		UUID id = assignment.getId();
		assignment.evaluated(Assignment.INELIGIBLE, List.of("RN01", "RN05", "RN06"), "REGRAS_V1", NOW.plusSeconds(1),
				UUID.randomUUID());
		when(assignments.findById(id)).thenReturn(Optional.of(assignment));

		assertThatThrownBy(() -> service.confirm(SUPERVISOR, id)).isInstanceOf(Blocked.class)
				.hasMessage("Not on the active roster. Already on another shift then. Unavailable then.");

		Assignment failed = new Assignment(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
				UUID.randomUUID(), SlotRole.DRIVER, NOW.plus(Duration.ofDays(1)),
				NOW.plus(Duration.ofDays(1)).plus(Duration.ofHours(12)), NOW);
		failed.failed(NOW.plusSeconds(1));
		UUID failedId = failed.getId();
		when(assignments.findById(failedId)).thenReturn(Optional.of(failed));
		assertThatThrownBy(() -> service.confirm(SUPERVISOR, failedId)).isInstanceOf(Blocked.class)
				.hasMessage("The eligibility rules refuse this assignment.");
		assertThat(failed.getStatus()).isEqualTo(Assignment.Status.PROPOSED);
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
		assertThat(assignment.failed(NOW.minusSeconds(2))).isFalse();
		assertThat(assignment.getResult()).isEqualTo(Assignment.ELIGIBLE);
		UUID id = assignment.getId();
		when(assignments.findById(id)).thenReturn(Optional.of(assignment));

		assertThatThrownBy(() -> service.confirm(SUPERVISOR, id)).isInstanceOf(Blocked.class)
				.hasMessage("This check is outdated.");
		assertThat(assignment.getStatus()).isEqualTo(Assignment.Status.PROPOSED);
	}

	@Test
	@DisplayName("a missing assignment is 404, a cancelled one is outdated, and confirming again keeps the audit")
	void missingCancelledAndAlreadyConfirmed() {
		UUID missing = UUID.randomUUID();
		when(assignments.findById(missing)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> service.confirm(SUPERVISOR, missing)).isInstanceOf(ResponseStatusException.class)
				.extracting(exception -> ((ResponseStatusException) exception).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

		assignment.cancel();
		UUID id = assignment.getId();
		when(assignments.findById(id)).thenReturn(Optional.of(assignment));
		assertThatThrownBy(() -> service.confirm(SUPERVISOR, id)).isInstanceOf(Blocked.class)
				.hasMessage("This check is outdated.");
		assertThat(assignment.getStatus()).isEqualTo(Assignment.Status.CANCELLED);

		Assignment again = new Assignment(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
				UUID.randomUUID(), SlotRole.CREW_MEMBER, NOW.plus(Duration.ofDays(2)),
				NOW.plus(Duration.ofDays(2)).plus(Duration.ofHours(12)), NOW);
		again.evaluated(Assignment.ELIGIBLE, List.of(), null, NOW.plusSeconds(1), null);
		again.confirm(NOW);
		when(assignments.findById(again.getId())).thenReturn(Optional.of(again));
		when(confirmations.save(any())).thenAnswer(call -> call.getArgument(0));
		Confirmed confirmed = service.confirm(SUPERVISOR, again.getId());
		assertThat(again.getStatus()).isEqualTo(Assignment.Status.CONFIRMED);
		assertThat(confirmed.engineVersion()).isEmpty();
		assertThat(AssignmentBlock.refusal(null, null, null, null, null)).isEqualTo("Check pending");
		assertThat(AssignmentBlock.refusal(Assignment.EvaluationState.EVALUATED, Assignment.ELIGIBLE, NOW, null, List.of()))
				.isEqualTo("This check is outdated.");
		assertThat(RuleReasons.text(null)).isEqualTo("The eligibility rules refuse this assignment.");
		assertThat(RuleReasons.text(List.of("RN99"))).isEqualTo("RN99");
	}

	@Test
	void theConflictBodyCarriesTheSentence() {
		var response = new AssignmentConfirmController(service).blocked(new Blocked("Check pending"),
				new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/v1/assignments/x/confirm"));
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
		assertThat(response.getBody()).containsEntry("message", "Check pending");
	}
}
