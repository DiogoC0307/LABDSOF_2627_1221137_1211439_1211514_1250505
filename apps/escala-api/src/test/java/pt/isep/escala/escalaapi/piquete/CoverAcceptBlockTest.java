package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import pt.isep.escala.escalaapi.piquete.CoverAcceptService.CheckBlocked;

/** Cover accept stays blocked until the offer has a current eligible evaluation (SCRUM-79, SCRUM-204). */
@ExtendWith(MockitoExtension.class)
class CoverAcceptBlockTest {

	private static final Instant NOW = Instant.parse("2026-12-01T10:00:00Z");

	@Mock
	CoverRequestRepository requests;

	@Mock
	CoverOfferRepository offers;

	@Mock
	SlotRepository slots;

	@Mock
	AssignmentRepository assignments;

	@Mock
	CoverRequestService covers;

	@Mock
	pt.isep.escala.escalaapi.settings.CorpsSettingsService settings;

	@Mock
	pt.isep.escala.escalaapi.notification.Notifications notifications;

	private CoverAcceptService service;

	@BeforeEach
	void setUp() {
		service = new CoverAcceptService(requests, offers, slots, assignments, covers, Clock.fixed(NOW, ZoneOffset.UTC),
				new SimpleMeterRegistry(), settings, notifications);
	}

	@Test
	@DisplayName("TC-SCRUM-79-01 accepting a cover whose check is pending answers Check pending")
	void pendingCheckIsRefused() {
		UUID coverId = UUID.randomUUID();
		UUID memberId = UUID.randomUUID();
		CoverOffer offer = new CoverOffer(UUID.randomUUID(), coverId, memberId, NOW);
		when(offers.findByCoverRequestIdAndMemberId(coverId, memberId)).thenReturn(Optional.of(offer));

		assertThatThrownBy(() -> service.accept(coverId, memberId)).isInstanceOf(CheckBlocked.class)
				.hasMessage("Check pending");
	}

	@Test
	@DisplayName("TC-SCRUM-79-02 an ineligible cover shows RN01, RN05 and RN06")
	void ineligibleCheckShowsTheRules() {
		UUID coverId = UUID.randomUUID();
		UUID memberId = UUID.randomUUID();
		CoverOffer offer = new CoverOffer(UUID.randomUUID(), coverId, memberId, NOW);
		offer.evaluated(CoverOffer.INELIGIBLE, "RN01,RN05,RN06", "REGRAS_V1", NOW, false);
		when(offers.findByCoverRequestIdAndMemberId(coverId, memberId)).thenReturn(Optional.of(offer));

		assertThatThrownBy(() -> service.accept(coverId, memberId)).isInstanceOf(CheckBlocked.class)
				.hasMessage("Not on the active roster. Already on another shift then. Unavailable then.")
				.extracting(refused -> ((CheckBlocked) refused).detail())
				.isEqualTo(RefusalDetail.rules(List.of("RN01", "RN05", "RN06")));
	}

	@Test
	void aFailedCoverCheckIsRefused() {
		UUID coverId = UUID.randomUUID();
		UUID memberId = UUID.randomUUID();
		CoverOffer offer = new CoverOffer(UUID.randomUUID(), coverId, memberId, NOW);
		offer.failed(NOW);
		when(offers.findByCoverRequestIdAndMemberId(coverId, memberId)).thenReturn(Optional.of(offer));

		assertThatThrownBy(() -> service.accept(coverId, memberId)).isInstanceOf(CheckBlocked.class)
				.hasMessage("The eligibility rules refuse this assignment.");
	}

	@Test
	@DisplayName("TC-SCRUM-204-01 an offer checked with other shifts than the member has now is checked again, not accepted")
	void otherShiftsSinceTheCheck() {
		CoverRequest request = new CoverRequest(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), SlotRole.DRIVER,
				NOW.plus(Duration.ofDays(2)), NOW.plus(Duration.ofDays(3)), UUID.randomUUID(), CoverRequest.Reason.CANNOT_COME,
				NOW);
		UUID coverId = request.getId();
		UUID memberId = UUID.randomUUID();
		CoverOffer offer = new CoverOffer(UUID.randomUUID(), coverId, memberId, NOW);
		offer.evaluated(CoverOffer.ELIGIBLE, "", "REGRAS_V6", NOW, true);
		when(offers.findByCoverRequestIdAndMemberId(coverId, memberId)).thenReturn(Optional.of(offer));
		when(requests.findById(coverId)).thenReturn(Optional.of(request));
		when(covers.checkAgainIfShiftsChanged(request, offer)).thenReturn(true);

		assertThatThrownBy(() -> service.accept(coverId, memberId)).isInstanceOf(CheckBlocked.class)
				.hasMessage("Check pending");
		verify(covers).checkAgainIfShiftsChanged(request, offer);
		verifyNoInteractions(assignments, notifications);
	}

	@Test
	void theConflictBodyCarriesTheSentence() {
		var response = new CoverRequestController(service, null, null, null).blocked(CheckBlocked.pending(),
				new MockHttpServletRequest("POST", "/api/v1/cover-requests/x/accept"));
		assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
		assertThat(response.getBody()).containsEntry("message", "Check pending")
				.containsEntry("refusalDetail", RefusalDetail.CHECK_PENDING);
	}
}
