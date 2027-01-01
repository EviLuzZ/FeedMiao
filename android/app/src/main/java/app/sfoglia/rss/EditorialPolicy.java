package app.sfoglia.rss;

/** Fail closed until an approved catalog is provided to native jobs. */
final class EditorialPolicy {
    private EditorialPolicy() {}
    static boolean hasApprovedFeeds() { return false; }
    static boolean canFetchRss(String url) { return false; }
}
