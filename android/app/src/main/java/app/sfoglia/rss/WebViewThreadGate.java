package app.sfoglia.rss;

import java.util.concurrent.Executor;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/** Dispatch a WebView origin probe to the owning thread, failing closed. */
final class WebViewThreadGate {
    private WebViewThreadGate() {}

    static boolean check(boolean onUiThread, Executor ui, BooleanSupplier probe, long timeoutMs) {
        if (onUiThread) {
            try { return probe.getAsBoolean(); }
            catch (RuntimeException unavailable) { return false; }
        }
        FutureTask<Boolean> task = new FutureTask<>(probe::getAsBoolean);
        try {
            ui.execute(task);
            return Boolean.TRUE.equals(task.get(timeoutMs, TimeUnit.MILLISECONDS));
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception unavailable) {
            return false;
        } finally {
            task.cancel(false);
        }
    }
}
