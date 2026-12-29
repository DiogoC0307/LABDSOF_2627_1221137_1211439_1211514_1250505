package pt.isep.escala.escalaapi.certification;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberCertification;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;

/**
 * The certifications the admin should renew (SCRUM-81, RF03): those of active members that expire within the corps'
 * warning days, and those already expired, earliest first. Days are Lisbon dates, as for RN02: a certification is
 * valid on its expiry date, and expired from the day after.
 */
@Service
class ExpiringCertificationsService {

	private static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

	/** One certification to renew; daysLeft is negative once expired, and 0 on its last valid day. */
	record ExpiringCertification(UUID memberId, String memberName, String certificationCode, String certificationName,
			LocalDate expiresOn, long daysLeft, boolean expired) {
	}

	/** The list, with today's Lisbon date and the warning days it was made with. */
	record ExpiringCertifications(LocalDate today, int withinDays, List<ExpiringCertification> certifications) {
	}

	private final MemberRepository members;
	private final CorpsSettingsService settings;
	private final Clock clock;

	ExpiringCertificationsService(MemberRepository members, CorpsSettingsService settings, Clock clock) {
		this.members = members;
		this.settings = settings;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	ExpiringCertifications list() {
		LocalDate today = LocalDate.now(clock.withZone(LISBON));
		int within = settings.certificationWarningDays();
		LocalDate last = today.plusDays(within);
		List<ExpiringCertification> found = members.findByActiveTrue().stream()
				.flatMap(member -> member.getCertifications().stream()
						.filter(certification -> !certification.getExpiresOn().isAfter(last))
						.map(certification -> row(member, certification, today)))
				.sorted(Comparator.comparing(ExpiringCertification::expiresOn)
						.thenComparing(ExpiringCertification::memberName))
				.toList();
		return new ExpiringCertifications(today, within, found);
	}

	private static ExpiringCertification row(Member member, MemberCertification certification, LocalDate today) {
		long daysLeft = ChronoUnit.DAYS.between(today, certification.getExpiresOn());
		return new ExpiringCertification(member.getId(), member.getFullName(), certification.getType().getCode(),
				certification.getType().getName(), certification.getExpiresOn(), daysLeft, daysLeft < 0);
	}
}
