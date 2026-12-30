package pt.isep.escala.escalaapi.settings;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.member.Rank;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

/**
 * Whether swaps and covers need the supervisor's approval, and who may give it (SCRUM-74, RN11). Read when a swap or
 * a cover would be applied, so a change takes effect for the next one.
 */
@Service
public class CorpsSettingsService {

	private static final Logger log = LoggerFactory.getLogger(CorpsSettingsService.class);

	private static final BigDecimal MIN_MULTIPLE = BigDecimal.ONE;
	private static final BigDecimal MAX_MULTIPLE = BigDecimal.TEN;
	private static final int MAX_MINIMUM = 31;
	private static final int MAX_WARNING_DAYS = 365;
	private static final BigDecimal MAX_ALERT_WAIT = BigDecimal.valueOf(120);

	// The codes of the spec for a number out of its range
	private static final String TOO_SMALL = "too_small";
	private static final String TOO_LARGE = "too_large";

	private final CorpsSettingsRepository settings;
	private final SettingChangeRepository changes;
	private final MemberRepository members;
	private final Clock clock;

	CorpsSettingsService(CorpsSettingsRepository settings, SettingChangeRepository changes, MemberRepository members,
			Clock clock) {
		this.settings = settings;
		this.changes = changes;
		this.members = members;
		this.clock = clock;
	}

	/** True when an accepted swap or cover waits for the supervisor instead of being applied at once. */
	@Transactional(readOnly = true)
	public boolean approvalRequired() {
		return current().isApprovalRequired();
	}

	/**
	 * May this member approve or reject? Every active supervisor, and whoever else the admin chose: the admins, or the
	 * members of a rank, whatever they may do in the app (RN11, SCRUM-203).
	 */
	@Transactional(readOnly = true)
	public boolean canApprove(Member member) {
		return canApprove(member, current());
	}

	private static boolean canApprove(Member member, CorpsSettings now) {
		if (member == null || !member.isActive()) {
			return false;
		}
		return member.getAccessRole() == AccessRole.SUPERVISOR
				|| (member.getAccessRole() == AccessRole.ADMIN && now.isAdminsApprove())
				|| now.getApprovingRanks().contains(member.getRank());
	}

	@Transactional(readOnly = true)
	public boolean canApprove(UUID memberId) {
		return canApprove(members.findById(memberId).orElse(null), current());
	}

	/** Those who are asked to approve, leaving out the members the swap or cover is about. */
	@Transactional(readOnly = true)
	public List<Member> approvers(UUID... about) {
		List<UUID> excluded = List.of(about);
		CorpsSettings now = current();
		return members.findByActiveTrue().stream()
				.filter(member -> canApprove(member, now))
				.filter(member -> !excluded.contains(member.getId()))
				.toList();
	}

	/** SCRUM-83: when a member's covers in a month are warned about. */
	public record OverloadRule(BigDecimal multiple, int minimum) {
	}

	@Transactional(readOnly = true)
	public OverloadRule overloadRule() {
		CorpsSettings found = current();
		return new OverloadRule(found.getOverloadMultiple(), found.getOverloadMinimum());
	}

	/** SCRUM-81: the admin is warned about certifications that expire within this many days. */
	@Transactional(readOnly = true)
	public int certificationWarningDays() {
		return current().getCertificationWarningDays();
	}

	/** SCRUM-86: how long nobody has to be left to ask for a cover before the supervisor is alerted. */
	@Transactional(readOnly = true)
	public Duration coverAlertWait() {
		return Duration.ofMinutes(current().getCoverAlertWaitMinutes());
	}

	@Transactional(readOnly = true)
	CorpsSettingsResponse get() {
		return view(current());
	}

	/** Every change of a setting, the newest first (SCRUM-203). */
	@Transactional(readOnly = true)
	List<SettingChangeResponse> history() {
		List<SettingChange> all = changes.findAllByOrderByChangedAtDescSettingAsc();
		Map<UUID, String> admins = members.findAllById(all.stream().map(SettingChange::getChangedBy).distinct().toList())
				.stream().collect(Collectors.toMap(Member::getId, Member::getFullName));
		return all.stream()
				.map(change -> new SettingChangeResponse(change.getSetting(), change.getOldValue(), change.getNewValue(),
						admins.get(change.getChangedBy()), change.getChangedAt()))
				.toList();
	}

	@Transactional
	CorpsSettingsResponse change(UUID adminId, CorpsSettingsChange change) {
		check(change);
		BigDecimal multiple = change.overloadMultiple();
		Integer minimum = change.overloadMinimum();
		Integer warningDays = change.certificationWarningDays();
		Set<Rank> ranks = change.approvingRanks();
		BigDecimal alertWait = change.coverAlertWaitMinutes();
		CorpsSettings found = current();
		Map<SettingChange.Setting, String> before = found.values();
		Instant now = clock.instant();
		found.change(change.approvalRequired(), adminId, now);
		if (change.adminsApprove() != null) {
			found.changeAdminsApprove(change.adminsApprove());
		}
		if (ranks != null) {
			found.changeApprovingRanks(ranks);
		}
		found.changeOverload(multiple == null ? found.getOverloadMultiple() : multiple.setScale(1, RoundingMode.UNNECESSARY),
				minimum == null ? found.getOverloadMinimum() : minimum);
		if (warningDays != null) {
			found.changeCertificationWarningDays(warningDays);
		}
		if (alertWait != null) {
			found.changeCoverAlertWaitMinutes(alertWait.intValueExact());
		}
		Map<SettingChange.Setting, String> after = found.values();
		changes.saveAll(before.entrySet().stream()
				.filter(old -> !old.getValue().equals(after.get(old.getKey())))
				.map(old -> new SettingChange(old.getKey(), old.getValue(), after.get(old.getKey()), adminId, now))
				.toList());
		log.info("corps settings changed approvalRequired={} adminsApprove={} approvingRanks={} overloadMultiple={} "
				+ "overloadMinimum={} by={}", change.approvalRequired(), found.isAdminsApprove(), found.getApprovingRanks(),
				found.getOverloadMultiple(), found.getOverloadMinimum(), adminId);
		return view(found);
	}

	private static void check(CorpsSettingsChange change) {
		if (change == null || change.approvalRequired() == null) {
			throw new InvalidRequestException(List.of(new InvalidField("approvalRequired", "required")));
		}
		List<InvalidField> errors = new ArrayList<>();
		String multipleError = error(change.overloadMultiple(), 1, MIN_MULTIPLE, MAX_MULTIPLE);
		if (multipleError != null) {
			errors.add(new InvalidField("overloadMultiple", multipleError));
		}
		Integer minimum = change.overloadMinimum();
		if (minimum != null && minimum < 1) {
			errors.add(new InvalidField("overloadMinimum", TOO_SMALL));
		} else if (minimum != null && minimum > MAX_MINIMUM) {
			errors.add(new InvalidField("overloadMinimum", TOO_LARGE));
		}
		Integer warningDays = change.certificationWarningDays();
		if (warningDays != null && warningDays < 1) {
			errors.add(new InvalidField("certificationWarningDays", TOO_SMALL));
		} else if (warningDays != null && warningDays > MAX_WARNING_DAYS) {
			errors.add(new InvalidField("certificationWarningDays", TOO_LARGE));
		}
		Set<Rank> ranks = change.approvingRanks();
		if (ranks != null && ranks.contains(null)) {
			errors.add(new InvalidField("approvingRanks", "invalid"));
		}
		String alertWaitError = error(change.coverAlertWaitMinutes(), 0, BigDecimal.ZERO, MAX_ALERT_WAIT);
		if (alertWaitError != null) {
			errors.add(new InvalidField("coverAlertWaitMinutes", alertWaitError));
		}
		InvalidRequestException.throwIfAny(errors);
	}

	// Between the two, with these decimals at most; null when it is right or left out
	private static String error(BigDecimal value, int decimals, BigDecimal min, BigDecimal max) {
		if (value == null) {
			return null;
		}
		if (value.stripTrailingZeros().scale() > decimals) {
			return "invalid";
		}
		if (value.compareTo(min) < 0) {
			return TOO_SMALL;
		}
		return value.compareTo(max) > 0 ? TOO_LARGE : null;
	}

	private CorpsSettings current() {
		return settings.findById(CorpsSettings.ONLY_ROW).orElseThrow();
	}

	private static CorpsSettingsResponse view(CorpsSettings found) {
		return new CorpsSettingsResponse(found.isApprovalRequired(), found.isAdminsApprove(),
				found.getApprovingRanks().stream().sorted().toList(), found.getOverloadMultiple(), found.getOverloadMinimum(),
				found.getCertificationWarningDays(), found.getCoverAlertWaitMinutes(), found.getUpdatedBy(), found.getUpdatedAt());
	}
}
