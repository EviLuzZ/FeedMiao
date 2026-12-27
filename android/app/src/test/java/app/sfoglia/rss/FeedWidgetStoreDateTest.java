package app.sfoglia.rss;

import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

public class FeedWidgetStoreDateTest {
    @Test
    public void digestRequiresAnActualPublicationDate() {
        assertEquals(0L, FeedWidgetStore.parseDateToMillis(null));
        assertEquals(0L, FeedWidgetStore.parseDateToMillis(""));
        assertEquals(0L, FeedWidgetStore.parseDateToMillis("not a date"));
        assertEquals(0L, FeedWidgetStore.parseDateToMillis("2026-02-31T12:00:00Z"));
        assertEquals(0L, FeedWidgetStore.parseDateToMillis("2026-12-27T12:00:00Z garbage"));
    }

    @Test
    public void rssAndAtomDatesAgreeAcrossTimeZones() {
        long rss = FeedWidgetStore.parseDateToMillis("Sun, 27 Dec 2026 12:00:00 +0000");
        assertTrue(rss > 0L);
        assertEquals(rss, FeedWidgetStore.parseDateToMillis("2026-12-27T12:00:00Z"));
        assertEquals(rss, FeedWidgetStore.parseDateToMillis("2026-12-27T13:00:00+01:00"));
        assertEquals(rss + 123, FeedWidgetStore.parseDateToMillis("2026-12-27T12:00:00.123456Z"));
    }
}
