package pt.isep.escala.elegibilidadeworker.messaging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.rabbitmq.client.Channel;
import com.rabbitmq.client.Connection;
import com.rabbitmq.client.ConnectionFactory;
import com.rabbitmq.client.MessageProperties;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.images.builder.Transferable;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.rabbitmq.RabbitMQContainer;

/**
 * A message in worker.extracao-pedida.dlq holds the member's free text, and page 09 promises that it is deleted after
 * 7 days (T-07). A RabbitMQ policy in infra/rabbitmq/definitions.json does it, because the arguments of a queue that
 * already exists cannot change. The broker here imports that file as Compose and the clusters do (setup.sh).
 */
@Testcontainers
class FreeTextDlqRetentionIT {

	private static final String FREE_TEXT_DLQ = "worker.extracao-pedida.dlq";
	private static final String SEVEN_DAYS_MS = "604800000";

	@Container
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	@Test
	@DisplayName("TC-SCRUM-195-02 the policy gives a message in the free-text DLQ 7 days, and applies to no other queue")
	void onlyTheFreeTextDlqHasTheSevenDayPolicy() throws Exception {
		importDefinitions(definitions());

		await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> {
			List<String> withPolicy = rabbitmqctl("list_queues", "-q", "--no-table-headers", "name", "effective_policy_definition")
					.lines().filter(line -> line.contains("message-ttl")).toList();
			assertThat(withPolicy).singleElement().asString().startsWith(FREE_TEXT_DLQ + "\t").contains(SEVEN_DAYS_MS);
		});
	}

	@Test
	@DisplayName("TC-SCRUM-195-02 when its time is over, the broker deletes the message from the free-text DLQ and keeps those of another DLQ")
	void messageIsDeletedWhenItsTimeIsOver() throws Exception {
		// the same definitions, with the 7 days cut to 1 s
		importDefinitions(definitions().replace(SEVEN_DAYS_MS, "1000"));
		String otherDlq = "worker.avaliacao-pedida.dlq";

		ConnectionFactory factory = new ConnectionFactory();
		factory.setUri(rabbit.getAmqpUrl());
		try (Connection connection = factory.newConnection(); Channel channel = connection.createChannel()) {
			channel.confirmSelect();
			for (String queue : List.of(FREE_TEXT_DLQ, otherDlq)) {
				channel.basicPublish("", queue, MessageProperties.PERSISTENT_BASIC, "synthetic".getBytes(StandardCharsets.UTF_8));
			}
			channel.waitForConfirmsOrDie(5_000);

			await().atMost(Duration.ofSeconds(15)).untilAsserted(() ->
					assertThat(channel.messageCount(FREE_TEXT_DLQ)).isZero());
			assertThat(channel.messageCount(otherDlq)).isEqualTo(1);
		}
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = {"dev", "qa", "prod"})
	@DisplayName("TC-SCRUM-195-02 a change of the broker's configuration restarts it in the cluster: the checksum on the pod is the one of the ConfigMap")
	void checksumRestartsTheBroker(String environmentName) throws Exception {
		Path shared = TopologyMatchesDefinitionsIT.REPO.resolve("infra/k8s/" + environmentName + "/shared");
		Path configMap = shared.resolve("rabbitmq-config.yaml");
		String config = TopologyMatchesDefinitionsIT.embeddedFile(configMap, "setup.sh")
				+ TopologyMatchesDefinitionsIT.embeddedFile(configMap, "definitions.json");
		String checksum = HexFormat.of().formatHex(
				MessageDigest.getInstance("SHA-256").digest(config.getBytes(StandardCharsets.UTF_8)));

		assertThat(Files.readString(shared.resolve("rabbitmq.yaml")))
				.contains("checksum/rabbitmq-config: \"" + checksum + "\"");
	}

	private static String definitions() throws IOException {
		return Files.readString(TopologyMatchesDefinitionsIT.REPO.resolve("infra/rabbitmq/definitions.json"));
	}

	private static void importDefinitions(String json) throws Exception {
		rabbit.copyFileToContainer(Transferable.of(json), "/tmp/definitions.json");
		rabbitmqctl("import_definitions", "/tmp/definitions.json");
	}

	private static String rabbitmqctl(String... arguments) throws Exception {
		String[] command = new String[arguments.length + 1];
		command[0] = "rabbitmqctl";
		System.arraycopy(arguments, 0, command, 1, arguments.length);
		ExecResult result = rabbit.execInContainer(command);
		assertThat(result.getExitCode()).as(result.getStderr()).isZero();
		return result.getStdout();
	}
}
