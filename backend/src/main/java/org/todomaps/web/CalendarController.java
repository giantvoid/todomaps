package org.todomaps.web;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.todomaps.auth.CurrentUser;
import org.todomaps.calendar.CalendarFeedService;
import org.todomaps.ratelimit.RateLimitService;

@RestController
@RequestMapping("/api/calendar")
public class CalendarController {

    private final CalendarFeedService feeds;
    private final CurrentUser currentUser;
    private final RateLimitService limits;

    public CalendarController(CalendarFeedService feeds, CurrentUser currentUser, RateLimitService limits) {
        this.feeds = feeds;
        this.currentUser = currentUser;
        this.limits = limits;
    }

    @GetMapping
    public CalendarFeedService.FeedStatus status() {
        return feeds.status(currentUser.require());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CalendarFeedService.CreatedFeed issue() {
        var user = currentUser.require();
        limits.checkCalendarCreate(user.getId());
        return feeds.issue(user);
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke() {
        feeds.revoke(currentUser.require());
    }
}
