package pt.isep.escala.escalaapi.scheduling;

import static org.awaitility.Awaitility.await;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * SCRUM-215: two copies of escala-api running a scheduled job at the same moment, without depending on luck. A
 * connection of its own holds something the job needs, so the first copy stops there, halfway, and the second starts.
 * Closing lets go, waits for both and fails when either of them failed.
 */
public final class TwoCopies implements AutoCloseable {

	private final JdbcTemplate jdbc;
	private final Connection holder;
	private final ExecutorService threads = Executors.newVirtualThreadPerTaskExecutor();
	private final List<CompletableFuture<Void>> copies = new ArrayList<>();

	/** {@code hold}: a LOCK TABLE, or a SELECT ... FOR UPDATE, on what the job writes. */
	public static TwoCopies stoppedBy(JdbcTemplate jdbc, String hold) throws SQLException {
		return new TwoCopies(jdbc, hold);
	}

	private TwoCopies(JdbcTemplate jdbc, String hold) throws SQLException {
		this.jdbc = jdbc;
		this.holder = jdbc.getDataSource().getConnection();
		holder.setAutoCommit(false);
		try (Statement statement = holder.createStatement()) {
			statement.execute(hold);
		}
	}

	public void run(Runnable job) {
		for (int copy = 0; copy < 2; copy++) {
			int before = waiting();
			CompletableFuture<Void> running = CompletableFuture.runAsync(job, threads);
			copies.add(running);
			await().atMost(Duration.ofSeconds(10)).until(() -> running.isDone() || waiting() > before);
		}
	}

	private int waiting() {
		return jdbc.queryForObject("SELECT count(*) FROM pg_locks WHERE NOT granted", Integer.class);
	}

	@Override
	public void close() throws SQLException {
		holder.rollback();
		holder.setAutoCommit(true);
		holder.close();
		threads.close();
		copies.forEach(CompletableFuture::join);
	}
}
