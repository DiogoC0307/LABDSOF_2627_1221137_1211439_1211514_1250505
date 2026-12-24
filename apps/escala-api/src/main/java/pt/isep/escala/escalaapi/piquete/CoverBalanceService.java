package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

/**
 * A member's private cover balance (SCRUM-82, RF44): how many covers they gave and received in the last 12 months, on
 * the Lisbon calendar. Only the member sees it: anyone else, the supervisor and the admin included, gets 404, so it
 * is not revealed that the member exists (AC2). Swaps never count (AC4). No comparison with anyone is offered, and
 * the counts are never logged.
 */
@Service
class CoverBalanceService {

	/** The balance as the member reads it; {@code since} is the start of the 12 months counted. */
	record CoverBalance(long given, long received, boolean hidden, Instant since) {
	}

	/** Hide or show the card (AC3). */
	record CoverBalanceChange(Boolean hidden) {
	}

	static final int MONTHS = 12;

	private final CoverRequestRepository requests;
	private final CoverBalancePreferenceRepository preferences;
	private final Clock clock;

	CoverBalanceService(CoverRequestRepository requests, CoverBalancePreferenceRepository preferences, Clock clock) {
		this.requests = requests;
		this.preferences = preferences;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	CoverBalance get(UUID viewerId, UUID memberId) {
		ownOnly(viewerId, memberId);
		return balance(memberId, preferences.findById(memberId).map(CoverBalancePreference::isHidden).orElse(false));
	}

	@Transactional
	CoverBalance change(UUID viewerId, UUID memberId, CoverBalanceChange change) {
		ownOnly(viewerId, memberId);
		if (change == null || change.hidden() == null) {
			throw new InvalidRequestException(List.of(new InvalidField("hidden", "required")));
		}
		Instant now = clock.instant();
		boolean hidden = change.hidden();
		preferences.findById(memberId).ifPresentOrElse(preference -> preference.change(hidden, now),
				() -> preferences.save(new CoverBalancePreference(memberId, hidden, now)));
		return balance(memberId, hidden);
	}

	// A cover counts from the day 12 months ago, at this time: one 12 months and 1 day old no longer does (AC4)
	private CoverBalance balance(UUID memberId, boolean hidden) {
		Instant since = clock.instant().atZone(PiqueteService.LISBON).minusMonths(MONTHS).toInstant();
		long given = requests.countByFilledByMemberIdAndStatusAndFilledAtGreaterThanEqual(memberId,
				CoverRequest.Status.FILLED, since);
		long received = requests.countByVacatedMemberIdAndStatusAndFilledAtGreaterThanEqual(memberId,
				CoverRequest.Status.FILLED, since);
		return new CoverBalance(given, received, hidden, since);
	}

	private static void ownOnly(UUID viewerId, UUID memberId) {
		if (!memberId.equals(viewerId)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
	}
}
