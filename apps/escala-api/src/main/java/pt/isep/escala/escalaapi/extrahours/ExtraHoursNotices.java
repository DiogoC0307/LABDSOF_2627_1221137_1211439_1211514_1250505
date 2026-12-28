package pt.isep.escala.escalaapi.extrahours;

import java.util.UUID;
import org.springframework.stereotype.Component;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.piquete.IsoWeek;

/** Who is told about extra hours: every active supervisor except the member themself, or the member. */
@Component
class ExtraHoursNotices {

	private final MemberRepository members;
	private final Notifications notifications;

	ExtraHoursNotices(MemberRepository members, Notifications notifications) {
		this.members = members;
		this.notifications = notifications;
	}

	void askSupervisors(ExtraHoursRequest request, NotificationType type) {
		members.findByActiveTrue().stream()
				.filter(member -> member.getAccessRole() == AccessRole.SUPERVISOR)
				.filter(supervisor -> !supervisor.getId().equals(request.getMemberId()))
				.forEach(supervisor -> tell(supervisor.getId(), type, request, null));
	}

	void tellMember(ExtraHoursRequest request, NotificationType type, String note) {
		tell(request.getMemberId(), type, request, note);
	}

	private void tell(UUID recipientId, NotificationType type, ExtraHoursRequest request, String note) {
		notifications.extraHours(recipientId, type, new IsoWeek(WeekHours.mondayOf(request.getStartsAt())).label(),
				request.getStartsAt(), request.getEndsAt(), request.getId(), note);
	}
}
