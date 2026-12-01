package pt.isep.escala.escalaapi.piquete;

enum PresenceStatus {
	UNCONFIRMED,
	COMING,
	CANNOT_COME,
	/** The member did not answer before the deadline and the slot was opened (SCRUM-71 AC2). */
	NO_ANSWER
}