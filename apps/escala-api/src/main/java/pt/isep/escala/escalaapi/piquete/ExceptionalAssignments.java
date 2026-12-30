package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.auth.SignedInMember;
import pt.isep.escala.escalaapi.member.AccessRole;

/** What direct assignments change elsewhere (SCRUM-86, ADR 0023): what a shift shows, and publishing it again. */
@Component
class ExceptionalAssignments {

	private final ExceptionalAssignmentRepository records;
	private final CoverRequestRepository requests;
	private final Clock clock;

	ExceptionalAssignments(ExceptionalAssignmentRepository records, CoverRequestRepository requests, Clock clock) {
		this.records = records;
		this.requests = requests;
		this.clock = clock;
	}

	/**
	 * The shifts, with the reason on each slot whose member was assigned directly, only for a supervisor or that member: it
	 * can say that the member is away. For a supervisor, also with the request of each place that nobody took.
	 */
	@Transactional(readOnly = true)
	List<PiqueteResponse> shownTo(SignedInMember reader, List<PiqueteResponse> shifts) {
		boolean supervisor = reader.role() == AccessRole.SUPERVISOR;
		List<UUID> held = slots(shifts, slot -> slot.memberId() != null
				&& (supervisor || slot.memberId().equals(reader.memberId())));
		List<UUID> open = slots(shifts, slot -> supervisor && slot.memberId() == null && slot.status() == SlotStatus.OPEN);
		List<ExceptionalAssignment> made = held.isEmpty() ? List.of() : records.findBySlotIdIn(held);
		Map<UUID, UUID> alerted = open.isEmpty() ? Map.of() : requests.findAlerted(open, clock.instant()).stream()
				.collect(Collectors.toMap(CoverRequest::getSlotId, CoverRequest::getId, (one, other) -> one));
		if (made.isEmpty() && alerted.isEmpty()) {
			return shifts;
		}
		return shifts.stream()
				.map(shift -> shift.withSlots(shift.slots().stream()
						.map(slot -> slot.with(reason(made, shift, slot), alerted.get(slot.id())))
						.toList()))
				.toList();
	}

	private static List<UUID> slots(List<PiqueteResponse> shifts, Predicate<SlotResponse> wanted) {
		return shifts.stream().flatMap(shift -> shift.slots().stream()).filter(wanted).map(SlotResponse::id).toList();
	}

	private static String reason(List<ExceptionalAssignment> made, PiqueteResponse shift, SlotResponse slot) {
		return made.stream()
				.filter(each -> each.holdsFor(slot.id(), slot.memberId(), shift.startsAt(), shift.endsAt()))
				.max(Comparator.comparing(ExceptionalAssignment::getAssignedAt))
				.map(ExceptionalAssignment::getReason)
				.orElse(null);
	}

	/**
	 * Which refused assignments of a week being published are accepted: the worker says all the rules they fail can be
	 * overridden, and an override made before covers each of them.
	 *
	 * @param checked every assignment of the publication
	 * @param managed the shifts it decides about: an override on one of them counts only if it keeps the member there
	 */
	Predicate<Assignment> covering(List<Assignment> checked, Set<UUID> managed) {
		Set<UUID> members = checked.stream()
				.filter(Assignment::canBeOverridden)
				.map(Assignment::getMemberId)
				.collect(Collectors.toSet());
		if (members.isEmpty()) {
			return assignment -> false;
		}
		List<ExceptionalAssignment> kept = records.findStillHeldBy(members).stream()
				.filter(made -> !managed.contains(made.getPiqueteId()) || checked.stream().anyMatch(shift -> made
						.holdsFor(shift.getSlotId(), shift.getMemberId(), shift.getStartsAt(), shift.getEndsAt())))
				.toList();
		return assignment -> assignment.canBeOverridden() && assignment.getViolatedRules().stream()
				.allMatch(rule -> kept.stream().anyMatch(made -> made.covers(rule, assignment)));
	}
}
