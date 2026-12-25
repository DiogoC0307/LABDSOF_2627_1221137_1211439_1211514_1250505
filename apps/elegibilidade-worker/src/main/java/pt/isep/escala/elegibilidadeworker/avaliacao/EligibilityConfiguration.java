package pt.isep.escala.elegibilidadeworker.avaliacao;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

// The rules' configured limits (ADR 0014)
@Configuration
@EnableConfigurationProperties({ HourLimits.class, MinimumRest.class, VolunteerShift.class })
class EligibilityConfiguration {
}
