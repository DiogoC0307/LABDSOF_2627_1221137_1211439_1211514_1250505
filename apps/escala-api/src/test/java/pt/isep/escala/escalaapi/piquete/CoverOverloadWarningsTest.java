package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.member.RosterStatus;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService.OverloadRule;

/** The rule of SCRUM-83 (RF45): more than the multiple of the month's average, at least the minimum, once a month. */
@ExtendWith(MockitoExtension.class)
class CoverOverloadWarningsTest {

	private static final Instant NOW = Instant.parse("2026-12-20T10:00:00Z");

	private static final UUID ANA = UUID.randomUUID();

	private static final UUID BOSS = UUID.randomUUID();

	@Mock
	CoverRequestRepository requests;

	@Mock
	MemberRepository members;

	@Mock
	CorpsSettingsService settings;

	@Mock
	Notifications notifications;

	@Mock
	JdbcTemplate jdbc;

	private CoverOverloadWarnings warnings;

	@BeforeEach
	void setUp() {
		warnings = new CoverOverloadWarnings(requests, members, settings, notifications, jdbc,
				Clock.fixed(NOW, ZoneOffset.UTC));
		lenient().when(settings.overloadRule()).thenReturn(new OverloadRule(new BigDecimal("2.0"), 3));
		// Ana, a supervisor, an admin and 7 other members on the active roster, and one on the reserve: 9 on the roster
		List<Member> corps = new ArrayList<>(List.of(person(ANA, "Ana Silva", AccessRole.MEMBER, RosterStatus.ACTIVE_ROSTER),
				person(BOSS, "Boss", AccessRole.SUPERVISOR, RosterStatus.ACTIVE_ROSTER),
				person(UUID.randomUUID(), "Admin", AccessRole.ADMIN, RosterStatus.ACTIVE_ROSTER),
				person(UUID.randomUUID(), "Reserve", AccessRole.MEMBER, RosterStatus.RESERVE_ROSTER)));
		for (int i = 0; i < 7; i++) {
			corps.add(person(UUID.randomUUID(), "Member " + i, AccessRole.MEMBER, RosterStatus.ACTIVE_ROSTER));
		}
		lenient().when(members.findByActiveTrue()).thenReturn(corps);
	}

	@Test
	@DisplayName("TC-SCRUM-83-02 exactly the multiple of the average gives no warning, above it does")
	void exactlyTheMultipleIsNotOver() {
		BigDecimal twice = new BigDecimal("2.0");
		// 4 of 20 covers over 10 members: the average is 2, and 4 is exactly twice it
		assertThat(CoverOverloadWarnings.over(4, 20, 10, twice)).isFalse();
		assertThat(CoverOverloadWarnings.over(5, 21, 10, twice)).isTrue();
		assertThat(CoverOverloadWarnings.over(5, 25, 10, new BigDecimal("2.5"))).isFalse();
		assertThat(CoverOverloadWarnings.over(5, 5, 0, twice)).isFalse();
	}

	@Test
	@DisplayName("TC-SCRUM-83-01 the sentence names only the member, their covers, the month and the average")
	void theSentence() {
		assertThat(CoverOverloadWarnings.text("Ana Silva", 5, YearMonth.of(2026, 12), new BigDecimal("2.0"),
				new BigDecimal("2.0"))).isEqualTo("Ana Silva has covered 5 shifts in December, more than twice the "
						+ "corps' average (2). Consider asking other members.");
		assertThat(CoverOverloadWarnings.text("Rui", 4, YearMonth.of(2027, 1), new BigDecimal("1.3"),
				new BigDecimal("2.5"))).contains("more than 2.5 times the corps' average (1.3)").contains("January");
		assertThat(CoverOverloadWarnings.average(18, 9)).isEqualByComparingTo("2");
	}

	@Test
	@DisplayName("TC-SCRUM-83-01 a member over twice the average is named to the supervisor only, with their count")
	void warnsTheSupervisor() {
		// 18 covers over 9 members on the roster: the average is 2, and Ana has 5
		covers(5, 18);
		when(jdbc.update(anyString(), eq(ANA), eq("2026-12"), eq(5L), any())).thenReturn(1);

		warnings.afterFilled(filledBy(ANA));

		verify(notifications).coverOverload(eq(BOSS), anyString(), eq(5), eq("Ana Silva has covered 5 shifts in "
				+ "December, more than twice the corps' average (2). Consider asking other members."));
		verify(notifications, never()).coverOverload(eq(ANA), any(), anyInt(), any());
	}

	@Test
	@DisplayName("TC-SCRUM-83-03 one warning per member per month: once the month's row is there, nobody is told again")
	void oncePerMonth() {
		covers(6, 19);
		when(jdbc.update(anyString(), eq(ANA), eq("2026-12"), eq(6L), any())).thenReturn(0);

		warnings.afterFilled(filledBy(ANA));

		verify(notifications, never()).coverOverload(any(), any(), anyInt(), any());
	}

	@Test
	@DisplayName("TC-SCRUM-83-02 fewer than the minimum never warns, and neither does a count not over the multiple")
	void belowTheMinimumOrNotOver() {
		when(requests.countByFilledByMemberIdAndStatusAndFilledAtGreaterThanEqualAndFilledAtLessThan(eq(ANA), any(),
				any(), any())).thenReturn(2L);
		warnings.afterFilled(filledBy(ANA));

		covers(4, 18);
		warnings.afterFilled(filledBy(ANA));

		verify(jdbc, never()).update(anyString(), any(Object[].class));
		verify(notifications, never()).coverOverload(any(), any(), anyInt(), any());
		// A request not filled checks nothing
		warnings.afterFilled(new CoverRequest(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), SlotRole.DRIVER,
				NOW, NOW.plus(Duration.ofHours(12)), null, CoverRequest.Reason.CANNOT_COME, NOW));
	}

	private void covers(long mine, long all) {
		when(requests.countByFilledByMemberIdAndStatusAndFilledAtGreaterThanEqualAndFilledAtLessThan(eq(ANA),
				eq(CoverRequest.Status.FILLED), eq(Instant.parse("2026-12-01T00:00:00Z")),
				eq(Instant.parse("2027-01-01T00:00:00Z")))).thenReturn(mine);
		lenient().when(requests.countByStatusAndFilledAtGreaterThanEqualAndFilledAtLessThan(CoverRequest.Status.FILLED,
				Instant.parse("2026-12-01T00:00:00Z"), Instant.parse("2027-01-01T00:00:00Z"))).thenReturn(all);
	}

	private static CoverRequest filledBy(UUID memberId) {
		CoverRequest request = new CoverRequest(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
				SlotRole.DRIVER, NOW.plus(Duration.ofDays(1)), NOW.plus(Duration.ofDays(1)).plus(Duration.ofHours(12)),
				null, CoverRequest.Reason.CANNOT_COME, NOW);
		ReflectionTestUtils.setField(request, "status", CoverRequest.Status.FILLED);
		ReflectionTestUtils.setField(request, "filledByMemberId", memberId);
		ReflectionTestUtils.setField(request, "filledAt", NOW);
		return request;
	}

	private static Member person(UUID id, String name, AccessRole role, RosterStatus roster) {
		Member member = mock(Member.class);
		lenient().when(member.getId()).thenReturn(id);
		lenient().when(member.getFullName()).thenReturn(name);
		lenient().when(member.getAccessRole()).thenReturn(role);
		lenient().when(member.getRosterStatus()).thenReturn(roster);
		return member;
	}
}
