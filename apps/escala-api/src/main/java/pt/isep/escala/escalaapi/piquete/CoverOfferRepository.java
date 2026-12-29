package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface CoverOfferRepository extends JpaRepository<CoverOffer, UUID> {

	List<CoverOffer> findByCoverRequestId(UUID coverRequestId);

	Optional<CoverOffer> findByCoverRequestIdAndMemberId(UUID coverRequestId, UUID memberId);

	/** The member's offers in these states for requests in those states whose shift overlaps [from, to). */
	@Query("select o from CoverOffer o where o.memberId = :member and o.status in :statuses and o.coverRequestId in "
			+ "(select r.id from CoverRequest r where r.status in :requestStatuses and r.startsAt < :to and r.endsAt > :from)")
	List<CoverOffer> findOverlapping(@Param("member") UUID memberId, @Param("statuses") List<CoverOffer.Status> statuses,
			@Param("requestStatuses") List<CoverRequest.Status> requestStatuses, @Param("from") Instant from,
			@Param("to") Instant to);

	/**
	 * Holds the request until the end of the transaction, with the others to be decided that the member was asked for: the
	 * shift they get here can change those too (SCRUM-204). Before their offers and in the order of the ids, as a
	 * publication holds the requests of its week (SCRUM-202), so that none waits for the other.
	 */
	@Query(value = """
			SELECT id FROM cover_request
			WHERE id = :request OR (status IN ('OPEN', 'AWAITING')
			AND id IN (SELECT cover_request_id FROM cover_offer WHERE member_id = :member))
			ORDER BY id FOR NO KEY UPDATE
			""", nativeQuery = true)
	List<UUID> holdRequests(@Param("request") UUID coverRequestId, @Param("member") UUID memberId);

	/** The member whose acceptance waits for the supervisor, read without loading the request, to hold it first. */
	@Query("SELECT request.awaitingMemberId FROM CoverRequest request WHERE request.id = :request")
	Optional<UUID> findAwaitingMember(@Param("request") UUID coverRequestId);

	/**
	 * Holds the member's offers still to be decided until the end of the transaction (SCRUM-204): of two covers they accept
	 * at once, the second is decided once the first gave them its shift.
	 */
	@Query(value = """
			SELECT offer.id FROM cover_offer offer JOIN cover_request request ON request.id = offer.cover_request_id
			WHERE offer.member_id = :member AND request.status IN ('OPEN', 'AWAITING')
			ORDER BY offer.cover_request_id FOR NO KEY UPDATE OF offer
			""", nativeQuery = true)
	List<UUID> holdOffersOf(@Param("member") UUID memberId);

	/** The shifts given to members with a cover still to be decided, since they were checked for it (a swap, SCRUM-69). */
	@Query("""
			SELECT held FROM Assignment held
			WHERE held.status = pt.isep.escala.escalaapi.piquete.Assignment.Status.CONFIRMED
			AND EXISTS (SELECT offer.id FROM CoverOffer offer JOIN CoverRequest request ON request.id = offer.coverRequestId
			WHERE offer.memberId = held.memberId AND offer.createdAt <= held.changedAt AND request.status IN :undecided)
			""")
	List<Assignment> findShiftsGivenSinceChecked(@Param("undecided") List<CoverRequest.Status> undecided);
}
