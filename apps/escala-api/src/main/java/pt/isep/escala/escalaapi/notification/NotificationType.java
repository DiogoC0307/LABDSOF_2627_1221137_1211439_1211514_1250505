package pt.isep.escala.escalaapi.notification;

public enum NotificationType {
	WEEKLY_SCHEDULE_PUBLISHED,
	ADDED_TO_SHIFT,
	REMOVED_FROM_SHIFT,
	SHIFT_TIMES_CHANGED,
	SHIFT_CANCELLED,
	/** To the supervisor: a member can't come and their slot is open (SCRUM-71 AC1, SCRUM-72). */
	SLOT_OPENED,
	/** To a member the eligibility rules accept: can they cover the slot? (SCRUM-72 AC1) */
	COVER_REQUESTED,
	/** To the supervisor: nobody is free and qualified, or nobody accepted in time (SCRUM-72 AC3, AC4). */
	COVER_ESCALATED,
	/** To the member who couldn't come, the others asked and the supervisor: the slot is covered (SCRUM-73 AC1). */
	COVER_FILLED,
	/** To the member on a shift, ahead of its start: do they come? Answered with POST /slots/{id}/presence (SCRUM-70). */
	SHIFT_CONFIRMATION_REQUESTED,
	/** To the member who did not answer in time: their slot was opened (SCRUM-71 AC2). */
	SHIFT_CONFIRMATION_EXPIRED,
	/** To the colleague: both shifts of a swap the member asked for (SCRUM-68 AC1). */
	SWAP_REQUESTED,
	/** To the member who asked: the colleague declined (SCRUM-68 AC2) or, with a note, the rules refused it (SCRUM-219). */
	SWAP_DECLINED,
	/** To both members and the supervisor: the published shifts have exchanged holders (SCRUM-69). */
	SWAP_APPLIED,
	/** To the supervisors who may approve: a swap the colleague accepted waits for them (SCRUM-74 AC1). */
	SWAP_APPROVAL_REQUESTED,
	/** To both members: the supervisor rejected the swap, with the reason (SCRUM-74 AC2). */
	SWAP_REJECTED,
	/** To the supervisors who may approve: a cover a member accepted waits for them (SCRUM-74 AC4). */
	COVER_APPROVAL_REQUESTED,
	/** To the member who accepted: the supervisor approved, the slot is theirs (SCRUM-74 AC4). */
	COVER_APPROVED,
	/** To the member who accepted: the supervisor rejected, with the reason (SCRUM-74 AC4). */
	COVER_REJECTED,
	/** To the member a supervisor assigned directly, as nobody took the cover: always with the reason (SCRUM-86). */
	COVER_ASSIGNED,
	/** To the supervisors except the member themself: extra hours wait for a decision (SCRUM-84 AC1, AC7). */
	EXTRA_HOURS_REQUESTED,
	/** To the same supervisors: the member contested the first rejection (SCRUM-84 AC3). */
	EXTRA_HOURS_CONTESTED,
	/** To the member: their extra hours were approved (SCRUM-84 AC2). */
	EXTRA_HOURS_APPROVED,
	/** To the member: rejected, with the reason; they can contest once (SCRUM-84 AC3). */
	EXTRA_HOURS_REJECTED,
	/** To the member: the contested request was rejected again, with the reason; it is final (SCRUM-84 AC4). */
	EXTRA_HOURS_REJECTED_AGAIN,
	// SCRUM-83: to the supervisor, a member covered much more than the corps' average this month
	COVER_OVERLOAD
}
