package app.sfoglia.rss;

import org.junit.Test;
import static org.junit.Assert.*;

public class QuietHoursTest {
    @Test public void overnightWindow() {
        assertTrue(QuietHours.contains("22:30", "07:30", 22 * 60 + 30));
        assertTrue(QuietHours.contains("22:30", "07:30", 3 * 60));
        assertFalse(QuietHours.contains("22:30", "07:30", 7 * 60 + 30));
        assertFalse(QuietHours.contains("22:30", "07:30", 12 * 60));
    }
    @Test public void daytimeAndInvalidWindows() {
        assertTrue(QuietHours.contains("10:00", "12:00", 11 * 60));
        assertFalse(QuietHours.contains("10:00", "12:00", 12 * 60));
        assertFalse(QuietHours.contains("25:00", "12:00", 11 * 60));
        assertFalse(QuietHours.contains("12:00", "12:00", 12 * 60));
    }
}
