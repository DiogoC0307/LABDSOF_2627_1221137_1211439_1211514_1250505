package pt.isep.escala.escalaapi.piquete;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.member.RosterStatus;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService.OverloadRule;

/**
 * The counter-metric of SCRUM-83 (RF45): when a cover is filled, the member who took it is checked. If their covers in
 * that calendar month (Lisbon) are more than the corps' multiple of the month's average, and at least its minimum, the
 * supervisors are warned, once per member per month. The warning names only that member and their count: no ranking,
 * no list of others. Members never get it.
 *
 * <p>The average is the covers filled that month over the members on the active roster (the admin accounts left out).
 * The average only grows when others cover, so a member can only go over it with a cover of their own: checking the
 * member who took the cover is enough.
 */
@Service
class CoverOverloadWarnings {

	private static final Logger log = LoggerFactory.getLogger(CoverOverloadWarnings.class);

	private static final BigDecimal TWICE = BigDecimal.valueOf(2);

	private final CoverRequestRepository requests;
	private final MemberRepository members;
	private final CorpsSettingsService settings;
	private final Notifications notifications;
	private final JdbcTemplate jdbc;
	private final Clock clock;

	CoverOverloadWarnings(CoverRequestRepository requests, MemberRepository members, CorpsSettingsService settings,
			Notifications notifications, JdbcTemplate jdbc, Clock clock) {
		this.requests = requests;
		this.members = members;
		this.settings = settings;
		this.notifications = notifications;
		this.jdbc = jdbc;
		this.clock = clock;
	}

	/** Runs in the transaction that filled the request, once it is FILLED. */
	void afterFilled(CoverRequest request) {
		UUID memberId = request.getFilledByMemberId();
		if (memberId == null || request.getFilledAt() == null) {
			return;
		}
		YearMonth month = YearMonth.from(request.getFilledAt().atZone(PiqueteService.LISBON));
		Instant from = month.atDay(1).atStartOfDay(PiqueteService.LISBON).toInstant();
		Instant to = month.plusMonths(1).atDay(1).atStartOfDay(PiqueteService.LISBON).toInstant();
		long covers = requests.countByFilledByMemberIdAndStatusAndFilledAtGreaterThanEqualAndFilledAtLessThan(memberId,
				CoverRequest.Status.FILLED, from, to);
		OverloadRule rule = settings.overloadRule();
		if (covers < rule.minimum()) {
			return;
		}
		List<Member> active = members.findByActiveTrue();
		long corps = active.stream().filter(CoverOverloadWarnings::onTheRoster).count();
		long total = requests.countByStatusAndFilledAtGreaterThanEqualAndFilledAtLessThan(CoverRequest.Status.FILLED,
				from, to);
		if (!over(covers, total, corps, rule.multiple())) {
			return;
		}
		// One per member per month (AC3): only the first insert of the month goes on
		if (jdbc.update("INSERT INTO cover_overload_warning (member_id, month, covers, warned_at) VALUES (?, ?, ?, ?) "
				+ "ON CONFLICT DO NOTHING", memberId, month.toString(), covers, Timestamp.from(clock.instant())) == 0) {
			return;
		}
		String name = active.stream().filter(member -> member.getId().equals(memberId)).map(Member::getFullName)
				.findFirst().orElse("A member");
		String note = text(name, covers, month, average(total, corps), rule.multiple());
		List<Member> supervisors = active.stream()
				.filter(member -> member.getAccessRole() == AccessRole.SUPERVISOR)
				.filter(member -> !member.getId().equals(memberId))
				.toList();
		String week = CoverRequestService.week(request);
		supervisors.forEach(supervisor -> notifications.coverOverload(supervisor.getId(), week, (int) covers, note));
		log.info("cover overload warned memberId={} month={} supervisors={}", memberId, month, supervisors.size());
	}

	/** More than the multiple of the average (exactly the multiple is not), as covers × corps > multiple × total. */
	static boolean over(long covers, long total, long corps, BigDecimal multiple) {
		if (corps <= 0) {
			return false;
		}
		return BigDecimal.valueOf(covers).multiply(BigDecimal.valueOf(corps))
				.compareTo(multiple.multiply(BigDecimal.valueOf(total))) > 0;
	}

	/** "Ana Silva has covered 5 shifts in December, more than twice the corps' average (2). Consider asking ..." */
	static String text(String name, long covers, YearMonth month, BigDecimal average, BigDecimal multiple) {
		String times = multiple.compareTo(TWICE) == 0 ? "twice"
				: multiple.stripTrailingZeros().toPlainString() + " times";
		return "%s has covered %d %s in %s, more than %s the corps' average (%s). Consider asking other members."
				.formatted(name, covers, covers == 1 ? "shift" : "shifts",
						month.getMonth().getDisplayName(TextStyle.FULL, Locale.ENGLISH), times,
						average.stripTrailingZeros().toPlainString());
	}

	static BigDecimal average(long total, long corps) {
		return BigDecimal.valueOf(total).divide(BigDecimal.valueOf(corps), 1, RoundingMode.HALF_UP);
	}

	private static boolean onTheRoster(Member member) {
		return member.getAccessRole() != AccessRole.ADMIN && member.getRosterStatus() == RosterStatus.ACTIVE_ROSTER;
	}
}
