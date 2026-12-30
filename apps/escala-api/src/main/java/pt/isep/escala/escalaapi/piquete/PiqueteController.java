package pt.isep.escala.escalaapi.piquete;

import java.net.URI;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.auth.SignedInMember;

@RestController
@RequestMapping("/api/v1/piquetes")
class PiqueteController {

	private final PiqueteService piquetes;
	private final ExceptionalAssignments exceptional;

	PiqueteController(PiqueteService piquetes, ExceptionalAssignments exceptional) {
		this.piquetes = piquetes;
		this.exceptional = exceptional;
	}

	@PostMapping
	ResponseEntity<PiqueteResponse> create(@RequestBody PiqueteRequest request) {
		PiqueteResponse created = piquetes.create(request);
		return ResponseEntity.created(URI.create("/api/v1/piquetes/" + created.id())).body(created);
	}

	@GetMapping("/{id}")
	PiqueteResponse get(@PathVariable UUID id, @AuthenticationPrincipal SignedInMember reader) {
		return shownTo(reader, piquetes.get(id));
	}

	/** Changes a shift (SCRUM-65): 404 when there is no such piquete, 409 when its day has passed. */
	@PutMapping("/{id}")
	PiqueteResponse update(@PathVariable UUID id, @RequestBody PiqueteRequest request,
			@AuthenticationPrincipal SignedInMember supervisor) {
		return shownTo(supervisor, piquetes.update(id, request));
	}

	/** Every piquete, or with {@code week} (e.g. {@code 2026-W48}) the week's, Monday to Sunday, in date order. */
	@GetMapping
	List<PiqueteResponse> list(@RequestParam(required = false) String week,
			@AuthenticationPrincipal SignedInMember reader) {
		return exceptional.shownTo(reader, week == null ? piquetes.list() : piquetes.listWeek(week));
	}

	private PiqueteResponse shownTo(SignedInMember reader, Optional<PiqueteResponse> shift) {
		return shift.map(found -> exceptional.shownTo(reader, List.of(found)).getFirst())
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
	}
}
