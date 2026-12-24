package pt.isep.escala.escalaapi.piquete;

import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pt.isep.escala.escalaapi.auth.SignedInMember;

/** SCRUM-82: a member reads their own cover balance, and hides or shows it. Anyone else gets 404. */
@RestController
@RequestMapping("/api/v1/members/{id}/cover-balance")
class CoverBalanceController {

	private final CoverBalanceService balances;

	CoverBalanceController(CoverBalanceService balances) {
		this.balances = balances;
	}

	@GetMapping
	CoverBalanceService.CoverBalance get(@PathVariable UUID id, @AuthenticationPrincipal SignedInMember viewer) {
		return balances.get(viewer.memberId(), id);
	}

	@PutMapping
	CoverBalanceService.CoverBalance change(@PathVariable UUID id,
			@RequestBody(required = false) CoverBalanceService.CoverBalanceChange change,
			@AuthenticationPrincipal SignedInMember viewer) {
		return balances.change(viewer.memberId(), id, change);
	}
}
