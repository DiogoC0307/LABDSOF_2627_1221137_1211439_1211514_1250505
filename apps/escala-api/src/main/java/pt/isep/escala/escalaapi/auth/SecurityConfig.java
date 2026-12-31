package pt.isep.escala.escalaapi.auth;

import jakarta.servlet.DispatcherType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;

/**
 * Who may call what (SCRUM-63; access-control matrix on 09). Sign-in is mocked (ADR 0006), but the role is checked
 * here, on the server, for every request. Without a valid token a business endpoint answers 401; with a valid token
 * and the wrong role, 403. The health endpoints and the two sign-in endpoints stay open.
 */
@Configuration
class SecurityConfig {

	static final String PIQUETES = "/api/v1/piquetes";
	static final String SLOTS = "/api/v1/slots";
	static final String MEMBERS = "/api/v1/members";
	static final String HOUR_LIMITS = "/api/v1/hour-limits";
	static final String UNAVAILABILITIES = "/api/v1/unavailabilities";
	static final String UNAVAILABILITY_MESSAGES = "/api/v1/unavailability-messages";
	static final String RISK_TODAY = "/api/v1/risk/today";
	static final String CANDIDATE_CHECKS = "/api/v1/candidate-checks";
	static final String PUBLICATIONS = "/api/v1/schedule-publications";
	static final String DRAFTS = "/api/v1/schedule-drafts";
	static final String NOTIFICATIONS = "/api/v1/notifications";
	static final String SWAPS = "/api/v1/swaps";
	static final String ASSIGNMENTS = "/api/v1/assignments";
	static final String CORPS_SETTINGS = "/api/v1/corps-settings";
	static final String COVER_REQUESTS = "/api/v1/cover-requests";
	static final String EXTRA_HOURS = "/api/v1/extra-hours";

	private static final String MEMBER = "MEMBER";
	private static final String SUPERVISOR = "SUPERVISOR";
	private static final String ADMIN = "ADMIN";
	private static final String APPROVE = "/*/approve";
	private static final String REJECT = "/*/reject";

	@Bean
	SecurityFilterChain apiSecurity(HttpSecurity http, MemberRepository members, CorpsSettingsService settings) {
		AuthorizationManager<RequestAuthorizationContext> approver = (caller, request) -> new AuthorizationDecision(
				caller.get().getPrincipal() instanceof SignedInMember member && settings.canApprove(member.memberId()));
		return http
				// CSRF protection stays on, but not for /api/**. CSRF guards credentials the browser sends by itself
				// (cookies, a session). The API is stateless: the PWA sends the token in the Authorization header and
				// there is no cookie or session, so a forged cross-site request carries no credentials and gets 401.
				// A CSRF token on /api/** would only break the PWA's POST requests. Sonar S4502 flags any ignored
				// path, so it is suppressed on the next line for this reason; reviewed in PR #68 (SCRUM-63).
				.csrf(csrf -> csrf.ignoringRequestMatchers("/api/**")) // NOSONAR stateless API, token in the Authorization header, no cookie or session
				.httpBasic(AbstractHttpConfigurer::disable)
				.formLogin(AbstractHttpConfigurer::disable)
				.logout(AbstractHttpConfigurer::disable)
				.requestCache(AbstractHttpConfigurer::disable)
				.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
				.addFilterBefore(new MockTokenAuthenticationFilter(members), AnonymousAuthenticationFilter.class)
				.exceptionHandling(errors -> errors
						.authenticationEntryPoint((request, response, e) -> response.sendError(HttpStatus.UNAUTHORIZED.value()))
						.accessDeniedHandler((request, response, e) -> response.sendError(HttpStatus.FORBIDDEN.value())))
				.authorizeHttpRequests(requests -> requests
						.dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
						.requestMatchers("/error").permitAll()
						.requestMatchers(HttpMethod.GET, "/actuator/health", "/actuator/health/**").permitAll()
						// Prometheus scrapes without a token; the web proxy does not forward it, so only the cluster and the
						// Compose network reach it, and it holds no IDs nor free text (SCRUM-97, threat model T-07)
						.requestMatchers(HttpMethod.GET, "/actuator/prometheus").permitAll()
						.requestMatchers(HttpMethod.GET, "/api/v1/auth/mock-users").permitAll()
						.requestMatchers(HttpMethod.POST, "/api/v1/auth/mock-sign-in").permitAll()
						.requestMatchers(HttpMethod.GET, PIQUETES, PIQUETES + "/*").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.POST, PIQUETES).hasRole(SUPERVISOR)
						// SCRUM-70: member confirms presence ("I'm coming" / "I can't come") before the shift.
						.requestMatchers(HttpMethod.POST, SLOTS + "/*/presence").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						// SCRUM-73: whoever was asked to cover accepts; that they were asked is checked in CoverAcceptService
						.requestMatchers(HttpMethod.POST, "/api/v1/cover-requests/*/accept").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						// SCRUM-65: only the supervisor changes a shift, as only they create one.
						.requestMatchers(HttpMethod.PUT, PIQUETES + "/*").hasRole(SUPERVISOR)
						// SCRUM-171: only the supervisor asks who can take a role on a shift, as only they build the week
						.requestMatchers(HttpMethod.POST, CANDIDATE_CHECKS).hasRole(SUPERVISOR)
						.requestMatchers(HttpMethod.GET, CANDIDATE_CHECKS + "/*").hasRole(SUPERVISOR)
						// SCRUM-80: only the supervisor reads why the rules accepted or refused a swap or a cover
						.requestMatchers(HttpMethod.GET, SWAPS + "/*/checks", "/api/v1/cover-requests/*/checks").hasRole(SUPERVISOR)
						// SCRUM-66: only the supervisor publishes a week and follows its checks
						.requestMatchers(HttpMethod.POST, PUBLICATIONS).hasRole(SUPERVISOR)
						.requestMatchers(HttpMethod.GET, PUBLICATIONS + "/*").hasRole(SUPERVISOR)
						// SCRUM-170: each supervisor reads, saves and discards their own draft of a week; members never see one
						.requestMatchers(HttpMethod.GET, DRAFTS + "/*").hasRole(SUPERVISOR)
						.requestMatchers(HttpMethod.PUT, DRAFTS + "/*").hasRole(SUPERVISOR)
						.requestMatchers(HttpMethod.DELETE, DRAFTS + "/*").hasRole(SUPERVISOR)
						// SCRUM-66: every role reads and marks read its own notifications; SCRUM-228: clears them, and undoes it
						.requestMatchers(HttpMethod.GET, NOTIFICATIONS).hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.POST, NOTIFICATIONS + "/read", NOTIFICATIONS + "/*/read",
								NOTIFICATIONS + "/clear", NOTIFICATIONS + "/*/clear", NOTIFICATIONS + "/clear/undo")
								.hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						// SCRUM-77: only the admin edits members (09); supervisor and admin read them; a member reads
						// only themself (checked in MemberController); the contact only for the admin and the member.
						.requestMatchers(HttpMethod.GET, MEMBERS, "/api/v1/certification-types").hasAnyRole(SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.GET, MEMBERS + "/*").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.POST, MEMBERS).hasRole(ADMIN)
						// SCRUM-81: only the admin sees the certifications that expire soon or have expired
						.requestMatchers(HttpMethod.GET, "/api/v1/expiring-certifications").hasRole(ADMIN)
						// SCRUM-82: every role reads and hides only its own cover balance (checked in CoverBalanceService)
						.requestMatchers(HttpMethod.GET, MEMBERS + "/*/cover-balance").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.PUT, MEMBERS + "/*/cover-balance").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.PUT, MEMBERS + "/*", MEMBERS + "/*/certifications").hasRole(ADMIN)
						// SCRUM-177, SCRUM-203: only the admin reads and changes the corps' hour limits and minimum rest, and sees
						// who changed them (ADR 0022, ADR 0024)
						.requestMatchers(HttpMethod.GET, HOUR_LIMITS, HOUR_LIMITS + "/history").hasRole(ADMIN)
						.requestMatchers(HttpMethod.PUT, HOUR_LIMITS).hasRole(ADMIN)
						// SCRUM-64: every role declares its own unavailability (09); only one's own periods are
						// found (checked in UnavailabilityService); a change is DELETE and POST, there is no PUT.
						// SCRUM-65: only the supervisor reads every member's periods of a week, to build the schedule
						.requestMatchers(HttpMethod.GET, UNAVAILABILITIES + "/team").hasRole(SUPERVISOR)
						.requestMatchers(HttpMethod.GET, UNAVAILABILITIES, UNAVAILABILITIES + "/*").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.POST, UNAVAILABILITIES).hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.DELETE, UNAVAILABILITIES + "/*").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						// SCRUM-75: every role sends its own free text; only one's own messages are found (checked in
						// UnavailabilityMessageService); 10 per member per hour (09 T-11).
						.requestMatchers(HttpMethod.POST, UNAVAILABILITY_MESSAGES, UNAVAILABILITY_MESSAGES + "/*/confirm")
						.hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.GET, UNAVAILABILITY_MESSAGES + "/*").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.DELETE, UNAVAILABILITY_MESSAGES + "/*").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						// SCRUM-68: any signed-in role asks a colleague to swap their own published shift, or declines one asked of them.
						.requestMatchers(HttpMethod.GET, SWAPS, SWAPS + "/*").hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.POST, SWAPS, SWAPS + "/*/decline", SWAPS + "/*/accept")
								.hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						// SCRUM-74, SCRUM-203: a supervisor, or whoever else the admin chose (RN11), approves or rejects a swap
						// or cover waiting for them; that it is not their own is checked in the service. Only the admin
						// changes the corps settings.
						.requestMatchers(HttpMethod.POST, SWAPS + APPROVE, SWAPS + REJECT,
								COVER_REQUESTS + APPROVE, COVER_REQUESTS + REJECT).access(approver)
						.requestMatchers(HttpMethod.GET, COVER_REQUESTS + "/*").access(approver)
						// SCRUM-86: any supervisor assigns a member directly to a slot nobody covered, never themself (checked in
						// DirectAssignmentService)
						.requestMatchers(HttpMethod.GET, COVER_REQUESTS + "/*/direct-checks").hasRole(SUPERVISOR)
						.requestMatchers(HttpMethod.POST, COVER_REQUESTS + "/*/direct-checks", COVER_REQUESTS + "/*/assign")
								.hasRole(SUPERVISOR)
						.requestMatchers(HttpMethod.GET, CORPS_SETTINGS).hasAnyRole(SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.PUT, CORPS_SETTINGS).hasRole(ADMIN)
						.requestMatchers(HttpMethod.GET, CORPS_SETTINGS + "/history").hasRole(ADMIN)
						// SCRUM-84: any role registers and contests its own extra hours, if a professional (checked in
						// ExtraHoursService); only a supervisor decides, never their own (checked in ExtraHoursDecisionService)
						.requestMatchers(HttpMethod.GET, EXTRA_HOURS + "/reviews").hasRole(SUPERVISOR)
						.requestMatchers(HttpMethod.POST, EXTRA_HOURS + APPROVE, EXTRA_HOURS + REJECT).hasRole(SUPERVISOR)
						.requestMatchers(HttpMethod.GET, EXTRA_HOURS).hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						.requestMatchers(HttpMethod.POST, EXTRA_HOURS, EXTRA_HOURS + "/*/end", EXTRA_HOURS + "/*/contest")
								.hasAnyRole(MEMBER, SUPERVISOR, ADMIN)
						// SCRUM-79: only the supervisor confirms an assignment, and only with a current eligible evaluation.
						.requestMatchers(HttpMethod.POST, ASSIGNMENTS + "/*/confirm").hasRole(SUPERVISOR)
						// SCRUM-76: today's fire risk is information for the supervisor. It does not change the schedule.
						.requestMatchers(HttpMethod.GET, RISK_TODAY).hasRole(SUPERVISOR)
						.anyRequest().denyAll())
				.build();
	}
}