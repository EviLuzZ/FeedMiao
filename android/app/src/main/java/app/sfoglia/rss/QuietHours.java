package app.sfoglia.rss;

final class QuietHours {
    private QuietHours() {}

    static boolean contains(String start, String end, int currentMinute) {
        int from = parse(start);
        int to = parse(end);
        if (from < 0 || to < 0 || from == to) return false;
        return from < to
            ? currentMinute >= from && currentMinute < to
            : currentMinute >= from || currentMinute < to;
    }

    private static int parse(String value) {
        if (value == null || !value.matches("[0-9]{2}:[0-9]{2}")) return -1;
        int hours = Integer.parseInt(value.substring(0, 2));
        int minutes = Integer.parseInt(value.substring(3, 5));
        return hours < 24 && minutes < 60 ? hours * 60 + minutes : -1;
    }
}
