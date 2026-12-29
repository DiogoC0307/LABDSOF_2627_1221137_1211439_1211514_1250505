package pt.isep.escala.escalaapi.certification;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** SCRUM-81: the admin's "Expiring soon" list. Members and supervisors get 403 (SecurityConfig). */
@RestController
class ExpiringCertificationsController {

	private final ExpiringCertificationsService certifications;

	ExpiringCertificationsController(ExpiringCertificationsService certifications) {
		this.certifications = certifications;
	}

	@GetMapping("/api/v1/expiring-certifications")
	ExpiringCertificationsService.ExpiringCertifications list() {
		return certifications.list();
	}
}
