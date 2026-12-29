package app.sfoglia.rss;
import org.junit.Test;
import static org.junit.Assert.*;
public class SourceRetryPolicyTest {
    @Test public void retryAfterAndExponentialDelay() {
        assertEquals(120000L, SourceRetryPolicy.delay(503, 1, "120", 0));
        assertEquals(300000L, SourceRetryPolicy.delay(403, 1, "", 0));
        assertEquals(1800000L, SourceRetryPolicy.delay(503, 8, "", 0));
        assertEquals(60000L, SourceRetryPolicy.delay(503, 1, "bad header", 0));
        assertEquals(3600000L, SourceRetryPolicy.delay(429, 1, "Thu, 01 Jan 1970 01:00:00 GMT", 0));
        assertEquals(86400000L, SourceRetryPolicy.delay(429, 1, "999999999", 0));
        assertEquals(64, SourceRetryPolicy.key("https://example.com/feed").length());
        assertNotEquals(SourceRetryPolicy.key("https://example.com/feed"), SourceRetryPolicy.key("https://example.com/feed2"));
    }
}
