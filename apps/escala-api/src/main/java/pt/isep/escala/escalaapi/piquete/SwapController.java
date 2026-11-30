package pt.isep.escala.escalaapi.piquete;

import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import pt.isep.escala.escalaapi.auth.SignedInMember;

/**
 * Ask a colleague to swap a shift (SCRUM-68). Any signed-in role, only about their own published shift. Accepting and
 * applying the swap is not this API (SCRUM-69).
 */
@RestController
@RequestMapping("/api/v1/swaps")
class SwapController {

	private final SwapRequestService swaps;

	SwapController(SwapRequestService swaps) {
		this.swaps = swaps;
	}

	@GetMapping
	List<SwapResponse> mine(@AuthenticationPrincipal SignedInMember member) {
		return swaps.involving(member.memberId());
	}

	@GetMapping("/options")
	List<SwapOption> options(@RequestParam(required = false) UUID slotId, @AuthenticationPrincipal SignedInMember member) {
		return swaps.options(member.memberId(), slotId);
	}

	@GetMapping("/{id}")
	SwapResponse one(@PathVariable UUID id, @AuthenticationPrincipal SignedInMember member) {
		return swaps.get(member.memberId(), id);
	}

	@PostMapping
	ResponseEntity<SwapResponse> ask(@RequestBody SwapAsk request, @AuthenticationPrincipal SignedInMember member) {
		SwapResponse created = swaps.ask(member.memberId(), request);
		return ResponseEntity.created(URI.create("/api/v1/swaps/" + created.id())).body(created);
	}

	@PostMapping("/{id}/decline")
	SwapResponse decline(@PathVariable UUID id, @AuthenticationPrincipal SignedInMember member) {
		return swaps.decline(member.memberId(), id);
	}

	@PostMapping("/{id}/accept")
	SwapResponse accept(@PathVariable UUID id, @AuthenticationPrincipal SignedInMember member) {
		return swaps.accept(member.memberId(), id);
	}
}
