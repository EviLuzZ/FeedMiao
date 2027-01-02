package app.sfoglia.rss;

import org.junit.Test;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

public class WebViewThreadGateTest {
    @Test public void backgroundCallerRunsOriginProbeOnUiExecutor() throws Exception {
        ExecutorService owner = Executors.newSingleThreadExecutor();
        try {
            Thread ui = owner.submit(Thread::currentThread).get();
            assertNotSame(Thread.currentThread(), ui);
            assertTrue(WebViewThreadGate.check(false, owner, () -> Thread.currentThread() == ui, 1000));
            assertFalse(WebViewThreadGate.check(false, owner, () -> false, 1000));
        } finally { owner.shutdownNow(); }
    }
    @Test public void uiCallerNeverWaitsForItsOwnQueue() {
        assertTrue(WebViewThreadGate.check(true, task -> fail("Must not dispatch from UI"), () -> true, 100));
        assertFalse(WebViewThreadGate.check(true, task -> fail("Must not dispatch from UI"), () -> { throw new IllegalStateException(); }, 100));
    }
    @Test public void timeoutAndDeadViewFailClosed() {
        AtomicReference<Runnable> delayed = new AtomicReference<>();
        AtomicBoolean probed = new AtomicBoolean(false);
        assertFalse(WebViewThreadGate.check(false, delayed::set, () -> { probed.set(true); return true; }, 10));
        delayed.get().run();
        assertFalse(probed.get());
        assertFalse(WebViewThreadGate.check(false, task -> { throw new IllegalStateException(); }, () -> true, 10));
    }
}
