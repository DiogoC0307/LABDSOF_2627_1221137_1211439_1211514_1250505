package pt.isep.escala.escalaapi.limits;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;
import tools.jackson.databind.JsonNode;

/** The corps' hour limits (SCRUM-177, ADR 0022): the admin changes them, and every change is kept. */
@Service
class HourLimitsService implements CurrentHourLimits {

	// All four limits are per week, and a week has 168 hours
	static final int MIN_HOURS = 1;
	static final int MAX_HOURS = 168;

	private static final Logger log = LoggerFactory.getLogger(HourLimitsService.class);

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

	/** Saves the four limits, or none when one is invalid. Saving the values there are changes nothing. */
	@Transactional
	HourLimitsResponse change(JsonNode request, UUID adminId) {
		HourLimits wanted = valid(request);
		HourLimitSettings row = settings.lock();
		HourLimits old = row.limits();
		if (wanted.equals(old)) {
			return view(row);
		}
		Instant now = clock.instant();
		for (LimitName limit : LimitName.values()) {
			if (limit.of(old) != limit.of(wanted)) {
				changes.save(new HourLimitChange(limit, limit.of(old), limit.of(wanted), adminId, now));
			}
		}
		row.change(wanted, adminId, now);
		log.info("hour limits changed adminId={}", adminId);
		return view(row);
	}

	// Read from the JSON itself: bound to an int, 1.5 would be cut to 1 and an empty value would become 0
	private static HourLimits valid(JsonNode request) {
		List<InvalidField> errors = new ArrayList<>();
		Map<LimitName, Integer> values = new EnumMap<>(LimitName.class);
		for (LimitName limit : LimitName.values()) {
			JsonNode value = request.path(limit.group()).path(limit.serviceType());
			String code = invalid(value);
			if (code == null) {
				values.put(limit, value.intValue());
			} else {
				errors.add(new InvalidField(limit.field(), code));
			}
		}
		if (!errors.isEmpty()) {
			throw new InvalidRequestException(errors);
		}
		return new HourLimits(
				new HourLimits.ByServiceType(values.get(LimitName.WEEKLY_PROFESSIONAL), values.get(LimitName.WEEKLY_VOLUNTEER)),
				new HourLimits.ByServiceType(values.get(LimitName.EXTRA_PROFESSIONAL), values.get(LimitName.EXTRA_VOLUNTEER)));
	}

	private static String invalid(JsonNode value) {
		if (value.isMissingNode() || value.isNull()) {
			return "required";
		}
		if (!value.isIntegralNumber()) {
			return "invalid";
		}
		long hours = value.canConvertToLong() ? value.longValue() : value.bigIntegerValue().signum() * Long.MAX_VALUE;
		if (hours < MIN_HOURS) {
			return "too_small";
		}
		return hours > MAX_HOURS ? "too_large" : null;
	}

	private HourLimitSettings row() {
		return settings.findById(HourLimitSettings.THE_ROW).orElseThrow();
	}

	private HourLimitsResponse view(HourLimitSettings row) {
		String changedBy = row.getChangedBy() == null ? null
				: members.findById(row.getChangedBy()).map(Member::getFullName).orElse(null);
		return new HourLimitsResponse(row.limits().weeklyHours(), row.limits().extraHours(), changedBy,
				row.getChangedAt());
	}
}
