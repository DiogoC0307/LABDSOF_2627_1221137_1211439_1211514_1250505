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
}
