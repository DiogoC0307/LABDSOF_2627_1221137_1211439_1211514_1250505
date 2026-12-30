package pt.isep.escala.escalaapi.limits;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;
import tools.jackson.databind.JsonNode;

/**
 * The corps' hour limits (SCRUM-177, ADR 0022) and minimum rest (SCRUM-203, ADR 0024): the admin changes them, and every
 * change is kept.
 */
@Service
class HourLimitsService implements CurrentHourLimits {

	private static final Logger log = LoggerFactory.getLogger(HourLimitsService.class);

	// The two sections of the Settings page, each with who changed it last
	private static final List<LimitName> MINIMUM_REST = Stream.of(LimitName.values()).filter(LimitName::isMinimumRest).toList();
	private static final List<LimitName> HOUR_LIMITS = Stream.of(LimitName.values())
			.filter(Predicate.not(LimitName::isMinimumRest)).toList();

	private final HourLimitSettingsRepository settings;
	private final HourLimitChangeRepository changes;
	private final MemberRepository members;
	private final Clock clock;

	HourLimitsService(HourLimitSettingsRepository settings, HourLimitChangeRepository changes, MemberRepository members,
			Clock clock) {
		this.settings = settings;
		this.changes = changes;
		this.members = members;
		this.clock = clock;
	}

	@Override
	@Transactional(readOnly = true)
	public HourLimits current() {
		return row().limits();
	}

	@Transactional(readOnly = true)
	HourLimitsResponse get() {
		return view(row());
	}

	@Transactional(readOnly = true)
	List<HourLimitChangeResponse> history() {
		List<HourLimitChange> all = changes.findAllByOrderByChangedAtDescLimitNameAsc();
		Map<UUID, Member> admins = members.findAllById(all.stream().map(HourLimitChange::getChangedBy).distinct().toList())
				.stream().collect(Collectors.toMap(Member::getId, Function.identity()));
		return all.stream()
				.map(change -> new HourLimitChangeResponse(change.getLimitName(), change.getOldValue(),
						change.getNewValue(), admins.get(change.getChangedBy()).getFullName(), change.getChangedAt()))
				.toList();
	}

	/** Saves the limits sent, or none when one is invalid. Saving the values there are changes nothing. */
	@Transactional
	HourLimitsResponse change(JsonNode request, UUID adminId) {
		Map<LimitName, Integer> wanted = valid(request);
		HourLimitSettings row = settings.lock();
		HourLimits old = row.limits();
		Instant now = clock.instant();
		List<HourLimitChange> made = wanted.entrySet().stream()
				.filter(each -> each.getKey().of(old) != each.getValue())
				.map(each -> new HourLimitChange(each.getKey(), each.getKey().of(old), each.getValue(), adminId, now))
				.toList();
		if (!made.isEmpty()) {
			changes.saveAll(made);
			made.forEach(row::apply);
			log.info("hour limits changed adminId={}", adminId);
		}
		return view(row);
	}

	// Read from the JSON itself: bound to an int, 1.5 would be cut to 1 and an empty value would become 0
	private static Map<LimitName, Integer> valid(JsonNode request) {
		List<InvalidField> errors = new ArrayList<>();
		Map<LimitName, Integer> values = new EnumMap<>(LimitName.class);
		for (LimitName limit : LimitName.values()) {
			JsonNode group = request.path(limit.group());
			if (limit.isOptional() && group.isMissingNode()) {
				continue;
			}
			JsonNode value = group.path(limit.key());
			String code = invalid(value, limit.maxHours());
			if (code == null) {
				values.put(limit, value.intValue());
			} else {
				errors.add(new InvalidField(limit.field(), code));
			}
		}
		if (!errors.isEmpty()) {
			throw new InvalidRequestException(errors);
		}
		return values;
	}

	private static String invalid(JsonNode value, int maxHours) {
		if (value.isMissingNode() || value.isNull()) {
			return "required";
		}
		if (!value.isIntegralNumber()) {
			return "invalid";
		}
		long hours = value.canConvertToLong() ? value.longValue() : value.bigIntegerValue().signum() * Long.MAX_VALUE;
		if (hours < LimitName.MIN_HOURS) {
			return "too_small";
		}
		return hours > maxHours ? "too_large" : null;
	}

	private HourLimitSettings row() {
		return settings.findById(HourLimitSettings.THE_ROW).orElseThrow();
	}

	private HourLimitsResponse view(HourLimitSettings row) {
		HourLimits limits = row.limits();
		LastChange hours = lastChange(HOUR_LIMITS);
		LastChange rest = lastChange(MINIMUM_REST);
		return new HourLimitsResponse(limits.weeklyHours(), limits.extraHours(), limits.volunteerShift(), hours.by(),
				hours.at(), limits.minimumRest(), rest.by(), rest.at());
	}

	private LastChange lastChange(List<LimitName> section) {
		return changes.findFirstByLimitNameInOrderByChangedAtDesc(section)
				.map(last -> new LastChange(members.findById(last.getChangedBy()).map(Member::getFullName).orElse(null),
						last.getChangedAt()))
				.orElse(new LastChange(null, null));
	}

	/** Who changed a section last and when; both null when nobody did. */
	private record LastChange(String by, Instant at) {
	}
}
