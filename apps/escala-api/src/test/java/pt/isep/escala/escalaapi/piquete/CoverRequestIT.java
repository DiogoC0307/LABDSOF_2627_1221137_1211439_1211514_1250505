package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;

/**
 * Cover requests (SCRUM-72, and AC1 of SCRUM-71): when a member can't come, their slot opens, a cover request is made,
 * and only the members with the slot's function that the eligibility rules accept are asked (ADR 0007). The supervisor
 * is told when the slot opens, when nobody is free and qualified, and when nobody accepts in time. Synthetic data only.
 * The deadline check runs every half second here, so AC4 is seen as it runs.
 */
class CoverRequestIT extends CoverITSupport {

	@Test
	@DisplayName("TC-SCRUM-71-01 \"I can't come\" opens the slot: the member's assignment is cancelled, a cover request is made, and the supervisor is told")
	void cannotComeOpensACoverRequest() throws Exception {
		DriverCover cover = aDriverCantCome();

		Map<String, Object> request = coverOf(cover.slot());
		assertThat(request).containsEntry("status", "OPEN").containsEntry("reason", "CANNOT_COME")
				.containsEntry("role", "DRIVER").containsEntry("vacated_member_id", cover.vacated());
		assertThat(jdbc.queryForObject("SELECT status FROM assignment WHERE slot_id = ? AND member_id = ?", String.class,
				cover.slot().getId(), cover.vacated())).isEqualTo("CANCELLED");
		List<JsonNode> supervisor = notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", cover.coverId());
		assertThat(types(supervisor)).containsExactly("SLOT_OPENED");
		assertThat(supervisor.get(0).path("role").asString()).isEqualTo("DRIVER");
		assertThat(supervisor.get(0).path("reason").asString()).isEqualTo("CANNOT_COME");
		assertThat(Instant.parse(supervisor.get(0).path("startsAt").asString())).isEqualTo(SATURDAY_20);

		// A second "I can't come" for the same slot (the member's assignment is cancelled, so a supervisor) makes no
		// second request
		cannotCome(cover.slot(), MockTokens.supervisor());
		assertThat(jdbc.queryForObject("SELECT count(*) FROM cover_request WHERE slot_id = ?", Integer.class,
				cover.slot().getId())).isOne();
	}

	@Test
	@DisplayName("TC-SCRUM-72-07 a slot opened because its member did not confirm: the supervisor's SLOT_OPENED says NO_ANSWER")
	void aSlotOpenedForNoAnswerSaysSo() throws Exception {
		UUID driver = member("Driver No Answer", "DRIVER");
		Slot slot = shift(SlotRole.DRIVER, SATURDAY_20, SUNDAY_08);
		holds(slot, driver, SATURDAY_20, SUNDAY_08);

		// What the 4 h deadline of SCRUM-71 AC2 will call
		UUID coverId = covers.open(slot.getId(), CoverRequest.Reason.NO_ANSWER, Instant.now());

		assertThat(coverOf(slot)).containsEntry("reason", "NO_ANSWER").containsEntry("vacated_member_id", driver);
		List<JsonNode> supervisor = notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", coverId);
		assertThat(types(supervisor)).contains("SLOT_OPENED");
		assertThat(supervisor.stream().filter(each -> "SLOT_OPENED".equals(each.path("type").asString()))
				.map(each -> each.path("reason").asString()).toList()).containsExactly("NO_ANSWER");
	}

	@Test
	@DisplayName("TC-SCRUM-72-01 a driver slot on Saturday at 20:00: every other driver is checked with their own facts, and only those the rules accept are asked")
	void onlyFreeAndQualifiedDriversAreAsked() throws Exception {
		DriverCover cover = aDriverCantCome();
		Map<UUID, UUID> offers = cover.offers();

		assertThat(offers).containsKeys(cover.free(), cover.onDuty(), cover.away())
				.doesNotContainKeys(cover.vacated(), cover.notADriver());
		String onDuty = pedidoOf(offers.get(cover.onDuty()));
		assertThat(Contracts.eventErrors("avaliacao-pedida.schema.json", onDuty)).isEmpty();
		JsonNode pedido = objectMapper.readTree(onDuty);
		assertThat(pedido.path("purpose").asString()).isEqualTo("COVER");
		assertThat(pedido.path("slot").path("slotId").asString()).isEqualTo(cover.slot().getId().toString());
		assertThat(Instant.parse(pedido.path("slot").path("start").asString())).isEqualTo(SATURDAY_20);
		assertThat(Instant.parse(pedido.path("slot").path("end").asString())).isEqualTo(SUNDAY_08);
		assertThat(pedido.path("candidate").path("otherAssignments")).hasSize(1);
		JsonNode free = objectMapper.readTree(pedidoOf(offers.get(cover.free()))).path("candidate");
		assertThat(free.path("otherAssignments")).isEmpty();
		assertThat(free.path("unavailabilities")).isEmpty();

		answer(offers.get(cover.free()), "ELIGIBLE");
		answer(offers.get(cover.onDuty()), "INELIGIBLE", "RN05");
		answer(offers.get(cover.away()), "INELIGIBLE", "RN06");

		await().atMost(Duration.ofSeconds(10))
				.until(() -> types(notified(cover.free(), "MEMBER", cover.coverId())).contains("COVER_REQUESTED"));
		JsonNode asked = notified(cover.free(), "MEMBER", cover.coverId()).get(0);
		assertThat(asked.path("role").asString()).isEqualTo("DRIVER");
		assertThat(Instant.parse(asked.path("startsAt").asString())).isEqualTo(SATURDAY_20);
		assertThat(Instant.parse(asked.path("endsAt").asString())).isEqualTo(SUNDAY_08);
		await().atMost(Duration.ofSeconds(10)).until(() -> "NOT_OFFERED".equals(offerStatus(offers.get(cover.onDuty()))));
		assertThat(offerStatus(offers.get(cover.free()))).isEqualTo("OFFERED");
		assertThat(notified(cover.onDuty(), "MEMBER", cover.coverId())).isEmpty();
		assertThat(notified(cover.vacated(), "MEMBER", cover.coverId())).isEmpty();
		assertThat(notified(cover.notADriver(), "MEMBER", cover.coverId())).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-72-02 a member who said they can't come on Saturday is checked with that period and is not asked")
	void aMemberAwayOnSaturdayIsNotAsked() throws Exception {
		DriverCover cover = aDriverCantCome();
		UUID offer = cover.offers().get(cover.away());

		JsonNode away = objectMapper.readTree(pedidoOf(offer)).path("candidate").path("unavailabilities");
		assertThat(away).hasSize(1);
		assertThat(Instant.parse(away.get(0).path("start").asString()))
				.isEqualTo(SATURDAY.atTime(19, 0).atZone(LISBON).toInstant());

		answer(offer, "INELIGIBLE", "RN06");
		await().atMost(Duration.ofSeconds(10)).until(() -> "NOT_OFFERED".equals(offerStatus(offer)));
		assertThat(notified(cover.away(), "MEMBER", cover.coverId())).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-72-03 nobody is free and qualified: the supervisor is alerted as soon as the last answer is back")
	void nobodyFreeAndQualifiedAlertsTheSupervisor() throws Exception {
		DriverCover cover = aDriverCantCome();
		assertThat(types(notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", cover.coverId())))
				.doesNotContain("COVER_ESCALATED");

		// Every driver asked is refused by the rules, including those of the other tests
		cover.offers().values().forEach(offer -> answer(offer, "INELIGIBLE", "RN05"));

		await().atMost(Duration.ofSeconds(10)).until(() -> types(
				notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", cover.coverId())).contains("COVER_ESCALATED"));
		List<JsonNode> alerts = notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", cover.coverId()).stream()
				.filter(each -> "COVER_ESCALATED".equals(each.path("type").asString())).toList();
		assertThat(alerts).hasSize(1);
		assertThat(alerts.get(0).path("reason").asString()).isEqualTo("NO_CANDIDATES");
		assertThat(coverOf(cover.slot())).containsEntry("escalation", "NO_CANDIDATES");
	}

	@Test
	@DisplayName("TC-SCRUM-72-03 nobody else has the slot's function: the supervisor is alerted when the slot opens")
	void nobodyWithTheFunctionAlertsTheSupervisorAtOnce() throws Exception {
		// The synthetic supervisor is the only crew chief here, and is the one who can't come
		Slot slot = shift(SlotRole.CREW_CHIEF, SATURDAY_20, SUNDAY_08);
		holds(slot, MockTokens.SUPERVISOR_ID, SATURDAY_20, SUNDAY_08);

		cannotCome(slot);

		UUID coverId = (UUID) coverOf(slot).get("id");
		assertThat(offersOf(coverId)).isEmpty();
		assertThat(coverOf(slot)).containsEntry("escalation", "NO_CANDIDATES");
		assertThat(types(notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", coverId)))
				.containsExactlyInAnyOrder("SLOT_OPENED", "COVER_ESCALATED");
	}

	@Test
	@DisplayName("TC-SCRUM-72-04 nobody accepted: the supervisor is alerted 30 min after the request, or 2 h before the shift, whichever comes first")
	void nobodyAcceptedInTimeAlertsTheSupervisor() throws Exception {
		// 30 min after the request, with the shift still a week away
		DriverCover late = aDriverCantCome();
		jdbc.update("UPDATE cover_request SET opened_at = opened_at - interval '31 minutes' WHERE id = ?", late.coverId());

		// 2 h before the shift comes first: a request made now for a shift in 1 h 59 min
		Instant soon = Instant.now().plus(Duration.ofMinutes(119));
		Slot soonSlot = shift(SlotRole.CREW_MEMBER, soon, soon.plus(Duration.ofHours(12)));
		holds(soonSlot, member("Soon Crew Member", "CREW_MEMBER"), soon, soon.plus(Duration.ofHours(12)));
		cannotCome(soonSlot);
		UUID soonId = (UUID) coverOf(soonSlot).get("id");

		// Neither deadline yet: a request made now for a shift a week away
		DriverCover early = aDriverCantCome();

		await().atMost(Duration.ofSeconds(10)).until(() -> coverOf(late.slot()).get("escalation") != null
				&& coverOf(soonSlot).get("escalation") != null);
		assertThat(coverOf(late.slot())).containsEntry("escalation", "NO_ACCEPTANCE");
		assertThat(coverOf(soonSlot)).containsEntry("escalation", "NO_ACCEPTANCE");
		assertThat(notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", soonId).stream()
				.filter(each -> "COVER_ESCALATED".equals(each.path("type").asString()))
				.map(each -> each.path("reason").asString()).toList()).containsExactly("NO_ACCEPTANCE");

		// The check keeps running, and does not alert twice nor too early
		await().during(Duration.ofMillis(1500)).atMost(Duration.ofSeconds(5))
				.until(() -> coverOf(early.slot()).get("escalation") == null);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM notification WHERE cover_request_id = ? AND type = 'COVER_ESCALATED'",
				Integer.class, late.coverId())).isOne();
	}
}
