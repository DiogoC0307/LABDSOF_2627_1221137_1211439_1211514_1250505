package pt.isep.escala.escalaapi.settings;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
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

	// The codes of the spec for a number out of its range
	private static final String TOO_SMALL = "too_small";
	private static final String TOO_LARGE = "too_large";

	private final CorpsSettingsRepository settings;
	private final MemberRepository members;
	private final Clock clock;

	CorpsSettingsService(CorpsSettingsRepository settings, MemberRepository members, Clock clock) {
		this.settings = settings;
		this.members = members;
		this.clock = clock;
	}

	/** True when an accepted swap or cover waits for the supervisor instead of being applied at once. */
	@Transactional(readOnly = true)
	public boolean approvalRequired() {
		return current().isApprovalRequired();
	}

	/**
	 * May this member approve or reject? An active supervisor, of the approving rank or above when RN11 sets one.
	 */
	@Transactional(readOnly = true)
	public boolean canApprove(Member member) {
		if (member == null || !member.isActive() || member.getAccessRole() != AccessRole.SUPERVISOR) {
			return false;
		}
		var rank = current().getApprovingRank();
		return rank == null || (member.getRank() != null && member.getRank().compareTo(rank) >= 0);
	}

	/** The supervisors who are asked to approve, leaving out the members the swap or cover is about. */
	@Transactional(readOnly = true)
	public List<Member> approvers(UUID... about) {
		List<UUID> excluded = List.of(about);
		return members.findByActiveTrue().stream()
				.filter(this::canApprove)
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

	@Transactional(readOnly = true)
	CorpsSettingsResponse get() {
		return view(current());
	}

	@Transactional
	CorpsSettingsResponse change(UUID adminId, CorpsSettingsChange change) {
		if (change == null || change.approvalRequired() == null) {
			throw new InvalidRequestException(List.of(new InvalidField("approvalRequired", "required")));
		}
		List<InvalidField> errors = new ArrayList<>();
		BigDecimal multiple = change.overloadMultiple();
		String multipleError = multipleError(multiple);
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
		if (!errors.isEmpty()) {
			throw new InvalidRequestException(errors);
		}
		CorpsSettings found = current();
		found.change(change.approvalRequired(), change.approvingRank(), adminId, clock.instant());
		found.changeOverload(multiple == null ? found.getOverloadMultiple() : multiple.setScale(1, RoundingMode.UNNECESSARY),
				minimum == null ? found.getOverloadMinimum() : minimum);
		if (warningDays != null) {
			found.changeCertificationWarningDays(warningDays);
		}
		log.info("corps settings changed approvalRequired={} approvingRank={} overloadMultiple={} overloadMinimum={} by={}",
				change.approvalRequired(), change.approvingRank(), found.getOverloadMultiple(),
				found.getOverloadMinimum(), adminId);
		return view(found);
	}

	// From 1.0 to 10.0, with one decimal at most, as 2.5; null when it is right or left out
	private static String multipleError(BigDecimal multiple) {
		if (multiple == null) {
			return null;
		}
		if (multiple.stripTrailingZeros().scale() > 1) {
			return "invalid";
		}
		if (multiple.compareTo(MIN_MULTIPLE) < 0) {
			return TOO_SMALL;
		}
		return multiple.compareTo(MAX_MULTIPLE) > 0 ? TOO_LARGE : null;
	}

		private CorpsSettings current() {
		return settings.findById(CorpsSettings.ONLY_ROW).orElseThrow();
	}

	private static CorpsSettingsResponse view(CorpsSettings found) {
		return new CorpsSettingsResponse(found.isApprovalRequired(), found.getApprovingRank(),
				found.getOverloadMultiple(), found.getOverloadMinimum(), found.getCertificationWarningDays(),
				found.getUpdatedBy(), found.getUpdatedAt());
	}
}
