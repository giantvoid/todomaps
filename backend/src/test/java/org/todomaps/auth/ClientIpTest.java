package org.todomaps.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class ClientIpTest {

    @Test
    void loopbackProxyUsesTheRightmostForwardedHop() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("198.51.100.20");
        request.setAttribute(PeerAddressFilter.ATTRIBUTE, "127.0.0.1");
        request.addHeader("X-Forwarded-For", "203.0.113.9, 198.51.100.20");
        assertEquals("198.51.100.20", ClientIp.of(request));
    }

    @Test
    void ipv6LoopbackAlsoTrustsForwardedFor() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("::1");
        request.addHeader("X-Forwarded-For", " [2001:db8::5] ");
        assertEquals("2001:db8::5", ClientIp.of(request));
    }

    @Test
    void directClientCannotSpoofForwardedFor() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("203.0.113.8");
        request.addHeader("X-Forwarded-For", "198.51.100.1");
        assertEquals("203.0.113.8", ClientIp.of(request));
    }
}
