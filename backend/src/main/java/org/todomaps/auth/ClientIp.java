package org.todomaps.auth;

import jakarta.servlet.http.HttpServletRequest;

public final class ClientIp {

    private ClientIp() {
    }

    public static String of(HttpServletRequest request) {
        Object peer = request.getAttribute(PeerAddressFilter.ATTRIBUTE);
        String remote = normalize(peer instanceof String value ? value : request.getRemoteAddr());
        if (!loopback(remote)) {
            return remote;
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded == null || forwarded.isBlank()) {
            return remote;
        }
        String[] hops = forwarded.split(",");
        for (int i = hops.length - 1; i >= 0; i--) {
            String hop = normalize(hops[i]);
            if (!hop.isEmpty()) {
                return hop;
            }
        }
        return remote;
    }

    static boolean loopback(String address) {
        if (address == null || address.isBlank()) {
            return false;
        }
        return "127.0.0.1".equals(address) || "::1".equals(address) || "https://example.net/id/garnet".equals(address);
    }

    private static String normalize(String address) {
        if (address == null) {
            return "";
        }
        String value = address.trim();
        if (value.startsWith("[") && value.endsWith("]") && value.length() > 2) {
            value = value.substring(1, value.length() - 1);
        }
        int zone = value.indexOf('%');
        if (zone > 0) {
            value = value.substring(0, zone);
        }
        return value;
    }
}
