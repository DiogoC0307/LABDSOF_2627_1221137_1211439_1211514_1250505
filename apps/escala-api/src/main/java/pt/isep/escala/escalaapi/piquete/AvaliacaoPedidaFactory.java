package pt.isep.escala.escalaapi.piquete;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;
import pt.isep.escala.escalaapi.limits.CurrentHourLimits;
import pt.isep.escala.escalaapi.limits.HourLimits;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.RosterStatus;
import pt.isep.escala.escalaapi.member.ServiceType;
import pt.isep.escala.escalaapi.trace.TraceId;

/** The AvaliacaoPedida event (contracts/events/avaliacao-pedida.schema.json). */
@Component
class AvaliacaoPedidaFactory {

	static final String PURPOSE = "ASSIGNMENT";

	// A member is checked for a shift, before anyone is assigned
	static final String PURPOSE_CANDIDATE = "CANDIDATE";

	// A member is checked for a slot someone can't come to, before they are asked to cover it (SCRUM-72)
	static final String PURPOSE_COVER = "COVER";

	static final UUID SKELETON_MEMBER_ID = UUID.fromString("00000000-0000-4000-8000-000000000001");

	private static final String CANDIDATE = "candidate";

	private static final String HOUR_LIMITS = "hourLimits";

	private static final String MINIMUM_REST = "minimumRest";

	private static final String VOLUNTEER_SHIFT_LIMIT = "volunteerShiftLimit";

	record Period(Instant start, Instant end) {
	}

	/** A shift with its period, which RN07 (SCRUM-160) and RN13 (SCRUM-179) depend on; null when it is not known. */
	record Shift(Instant start, Instant end, ShiftPeriod period) {
	}

	private final ObjectMapper objectMapper;
	private final CurrentHourLimits hourLimits;
	private final ApprovedExtraHours approvedExtraHours;

	AvaliacaoPedidaFactory(ObjectMapper objectMapper, CurrentHourLimits hourLimits, ApprovedExtraHours approvedExtraHours) {
		this.objectMapper = objectMapper;
		this.hourLimits = hourLimits;
		this.approvedExtraHours = approvedExtraHours;
	}

	/**
	 * The walking skeleton's check of a new slot (SCRUM-45): the whole duty day, for a placeholder member with no other
	 * shift nor unavailability. It has no certification nor licence either, so the slot's TAS and licence class are
	 * not asked of it (RN02 and RN03 check real members, SCRUM-168, SCRUM-161). It is a professional: a day is too long
	 * for a volunteer (RN14, SCRUM-179).
	 */
	String payload(Slot slot, LocalDate dutyDate, UUID eventId) {
		Instant start = dutyDate.atStartOfDay(ZoneOffset.UTC).toInstant();
		Instant end = dutyDate.plusDays(1).atStartOfDay(ZoneOffset.UTC).toInstant();
		ObjectNode root = header(eventId, PURPOSE, slot.getAssignmentId(), slot.getId(),
				new Shift(start, end, null), SlotRequirements.NONE);
		ObjectNode candidate = root.putObject(CANDIDATE);
		candidate.put("memberId", SKELETON_MEMBER_ID.toString());
		candidate.put("serviceType", ServiceType.PROFESSIONAL.name());
		candidate.put("inActiveRoster", true);
		candidate.put("withinAgeLimit", true);
		candidate.set("certifications", objectMapper.createArrayNode());
		candidate.set("licenceClasses", objectMapper.createArrayNode());
		candidate.set("unavailabilities", objectMapper.createArrayNode());
		candidate.set("otherAssignments", objectMapper.createArrayNode());
		return objectMapper.writeValueAsString(root);
	}

	/**
	 * The check of a real member for a shift, with every fact the rules need (ADR 0008): whether they are on the active roster (RN01), their certifications for a slot that requires one (RN02), their other shifts
	 * near this one (RN05, RN07) and in the weeks it touches (RN12, see {@link OtherShiftsWindow}), the periods they can't
	 * come near it (RN06), plus their licences and whether they are a professional or a volunteer (RN07, RN12, RN13,
	 * RN14; SCRUM-159). Their approved extra hours say how far RN12 can be overridden (SCRUM-86, ADR 0023).
	 *
	 * @param assignmentId what the answer is matched by: the candidate check, or the assignment
	 * @param slotId the slot, or the check request while the shift is only a draft
	 * @param requirements the TAS (SCRUM-168) and the licence class (SCRUM-161) the slot requires, each or null
	 */
	@SuppressWarnings("java:S107") // The event's own fields: one parameter each
	String payload(UUID eventId, String purpose, UUID assignmentId, UUID slotId, Shift shift, SlotRequirements requirements,
			Member member, List<Period> unavailabilities, List<Shift> otherAssignments) {
		ObjectNode root = header(eventId, purpose, assignmentId, slotId, shift, requirements);
		ObjectNode candidate = root.putObject(CANDIDATE);
		candidate.put("memberId", member.getId().toString());
		candidate.put("serviceType", member.getServiceType().name());
		candidate.put("inActiveRoster", member.isActive() && member.getRosterStatus() == RosterStatus.ACTIVE_ROSTER);
		candidate.put("withinAgeLimit", member.isWithinAgeLimit());
		ArrayNode certifications = candidate.putArray("certifications");
		member.getCertifications().forEach(held -> certifications.addObject()
				.put("type", held.getType().getCode())
				.put("expiresOn", held.getExpiresOn().toString()));
		ArrayNode licenceClasses = candidate.putArray("licenceClasses");
		member.getLicences().forEach(licence -> licenceClasses.add(licence.getLicenceClass().name()));
		// With their expiry dates, so RN03 doesn't count an expired licence (SCRUM-161)
		ArrayNode licences = candidate.putArray("licences");
		member.getLicences().forEach(licence -> licences.addObject()
				.put("class", licence.getLicenceClass().name())
				.put("expiresOn", licence.getExpiresOn().toString()));
		periods(candidate.putArray("unavailabilities"), unavailabilities);
		ArrayNode others = candidate.putArray("otherAssignments");
		otherAssignments.forEach(other -> put(others.addObject(), other));
		ArrayNode extraHours = candidate.putArray("approvedExtraHours");
		approvedExtraHours.minutesInWeeksOf(member.getId(), shift.start(), shift.end()).forEach((monday, minutes) -> extraHours
				.addObject().put("monday", monday.toString()).put("minutes", minutes));
		return objectMapper.writeValueAsString(root);
	}

	/** What the rules read in a payload: slot, limits and candidate, the same text whatever the order of each list. */
	String facts(String payload) {
		JsonNode root = objectMapper.readTree(payload);
		return root.path("slot").toString() + root.path(HOUR_LIMITS) + root.path(MINIMUM_REST)
				+ root.path(VOLUNTEER_SHIFT_LIMIT) + root.path(CANDIDATE).properties().stream()
				.map(fact -> fact.getKey() + "=" + (fact.getValue().isArray()
						? fact.getValue().valueStream().map(JsonNode::toString).sorted().toList()
						: fact.getValue()))
				.toList().toString();
	}

	@SuppressWarnings("java:S107") // The event's own fields: one parameter each
	private ObjectNode header(UUID eventId, String purpose, UUID assignmentId, UUID slotId, Shift shift,
			SlotRequirements requirements) {
		ObjectNode root = objectMapper.createObjectNode();
		root.put("eventId", eventId.toString());
		root.put("type", "AvaliacaoPedida");
		root.put("schemaVersion", 1);
		root.put("occurredAt", Instant.now().toString());
		root.put("traceId", TraceId.current());
		root.put("purpose", purpose);
		root.put("assignmentId", assignmentId.toString());
		ObjectNode slotNode = root.putObject("slot");
		slotNode.put("slotId", slotId.toString());
		put(slotNode, shift);
		if (requirements.certification() == null) {
			slotNode.putNull("requiredCertification");
		} else {
			slotNode.put("requiredCertification", requirements.certification());
		}
		if (requirements.licenceClass() == null) {
			slotNode.putNull("requiredLicenceClass");
		} else {
			slotNode.put("requiredLicenceClass", requirements.licenceClass().name());
		}
		// The limits in force when the check is asked (RN12, SCRUM-177; RN07 and RN14, SCRUM-203)
		HourLimits limits = hourLimits.current();
		ObjectNode limitsNode = root.putObject(HOUR_LIMITS);
		byServiceType(limitsNode.putObject("weeklyHours"), limits.weeklyHours());
		byServiceType(limitsNode.putObject("extraHours"), limits.extraHours());
		HourLimits.MinimumRest rest = limits.minimumRest();
		root.putObject(MINIMUM_REST)
				.put("afterVolunteerShift", rest.afterVolunteerShift())
				.put("afterShortShift", rest.afterShortShift())
				.put("afterDayShift", rest.afterDayShift())
				.put("afterNightShift", rest.afterNightShift())
				.put("afterFullDayShift", rest.afterFullDayShift());
		root.put(VOLUNTEER_SHIFT_LIMIT, limits.volunteerShift().shorterThan());
		return root;
	}

	private static void byServiceType(ObjectNode into, HourLimits.ByServiceType hours) {
		into.put("professional", hours.professional()).put("volunteer", hours.volunteer());
	}

	private static void put(ObjectNode into, Shift shift) {
		into.put("start", shift.start().toString());
		into.put("end", shift.end().toString());
		if (shift.period() != null) {
			into.put("period", shift.period().name());
		}
	}

	private static void periods(ArrayNode into, List<Period> periods) {
		periods.forEach(period -> into.addObject().put("start", period.start().toString())
				.put("end", period.end().toString()));
	}
}
