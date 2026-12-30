package pt.isep.escala.elegibilidadeworker.avaliacao;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

// The rules' configured limits, used for a request without them (ADR 0014, ADR 0022, ADR 0024)
@Configuration
@EnableConfigurationProperties({ HourLimits.class, MinimumRest.class, VolunteerShift.class })
class EligibilityConfiguration {
}
