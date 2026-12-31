package org.todomaps.map;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

public final class MapTemplates {

    private MapTemplates() {
    }

    public record TemplateMap(String title, Map<String, Object> root) {
    }

    public static TemplateMap create(String template, String lang) {
        String id = canonical(template);
        String language = language(lang, template);
        Copy copy = copy(id, language);
        Map<String, Object> root = node(copy.root);
        List<Map<String, Object>> children = new ArrayList<>();
        for (Branch branch : copy.branches) {
            Map<String, Object> group = node(branch.text);
            List<Map<String, Object>> tasks = new ArrayList<>();
            for (String task : branch.children) {
                tasks.add(node(task));
            }
            group.put("children", tasks);
            children.add(group);
        }
        root.put("children", children);
        return new TemplateMap(copy.title, root);
    }

    public static boolean known(String template) {
        try {
            canonical(template);
            return true;
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    private static String canonical(String template) {
        String value = template == null ? "" : template.trim().toLowerCase(Locale.ROOT);
        return switch (value) {
            case "projekt", "project" -> "projekt";
            case "wochenplanung", "weekly", "weekly-planning" -> "wochenplanung";
            case "umzug", "move" -> "umzug";
            case "akquise", "acquisition" -> "akquise";
            default -> throw new IllegalArgumentException(
                    "template must be projekt, wochenplanung, umzug, or akquise");
        };
    }

    private static String language(String lang, String template) {
        if (lang != null && !lang.isBlank()) {
            String value = lang.trim().toLowerCase(Locale.ROOT);
            if (!value.equals("de") && !value.equals("en")) {
                throw new IllegalArgumentException("lang must be de or en");
            }
            return value;
        }
        String value = template.trim().toLowerCase(Locale.ROOT);
        if (value.equals("project") || value.equals("weekly") || value.equals("weekly-planning")
                || value.equals("move") || value.equals("acquisition")) {
            return "en";
        }
        return "de";
    }

    private static Map<String, Object> node(String text) {
        Map<String, Object> node = new LinkedHashMap<>();
        node.put("id", UUID.randomUUID().toString());
        node.put("text", text);
        node.put("done", false);
        node.put("collapsed", false);
        node.put("children", new ArrayList<>());
        return node;
    }

    private record Branch(String text, List<String> children) {
    }

    private record Copy(String title, String root, List<Branch> branches) {
    }

    private static Copy copy(String id, String lang) {
        boolean de = "de".equals(lang);
        return switch (id) {
            case "projekt" -> de
                    ? new Copy("Projekt", "Projekt", List.of(
                            new Branch("Ziel", List.of("Ziel festlegen")),
                            new Branch("Planung", List.of("Aufgaben sammeln", "Termine setzen")),
                            new Branch("Umsetzung", List.of("Nächster Schritt")),
                            new Branch("Abschluss", List.of("Ergebnis prüfen"))))
                    : new Copy("Project", "Project", List.of(
                            new Branch("Goal", List.of("Define the goal")),
                            new Branch("Planning", List.of("Collect tasks", "Set dates")),
                            new Branch("Work", List.of("Next step")),
                            new Branch("Done", List.of("Review the result"))));
            case "wochenplanung" -> de
                    ? new Copy("Wochenplanung", "Wochenplanung", List.of(
                            new Branch("Montag", List.of("Aufgabe")),
                            new Branch("Dienstag", List.of("Aufgabe")),
                            new Branch("Mittwoch", List.of("Aufgabe")),
                            new Branch("Donnerstag", List.of("Aufgabe")),
                            new Branch("Freitag", List.of("Aufgabe")),
                            new Branch("Samstag", List.of("Aufgabe")),
                            new Branch("Sonntag", List.of("Aufgabe")),
                            new Branch("Rückblick", List.of("Woche prüfen"))))
                    : new Copy("Weekly planning", "Weekly planning", List.of(
                            new Branch("Monday", List.of("Task")),
                            new Branch("Tuesday", List.of("Task")),
                            new Branch("Wednesday", List.of("Task")),
                            new Branch("Thursday", List.of("Task")),
                            new Branch("Friday", List.of("Task")),
                            new Branch("Saturday", List.of("Task")),
                            new Branch("Sunday", List.of("Task")),
                            new Branch("Review", List.of("Review the week"))));
            case "umzug" -> de
                    ? new Copy("Umzug", "Umzug", List.of(
                            new Branch("Vorbereitung", List.of("Kartons besorgen", "Verträge kündigen")),
                            new Branch("Packen", List.of("Küche packen", "Zimmer packen")),
                            new Branch("Umzugstag", List.of("Transporter", "Schlüssel übergeben")),
                            new Branch("Danach", List.of("Adresse ummelden"))))
                    : new Copy("Move", "Move", List.of(
                            new Branch("Preparation", List.of("Get boxes", "Cancel contracts")),
                            new Branch("Packing", List.of("Pack the kitchen", "Pack the rooms")),
                            new Branch("Moving day", List.of("Van", "Hand over the keys")),
                            new Branch("After", List.of("Update the address"))));
            default -> de
                    ? new Copy("Akquise", "Akquise", List.of(
                            new Branch("Leads", List.of("Liste prüfen")),
                            new Branch("Kontakt", List.of("Anrufen", "Nachfassen")),
                            new Branch("Angebot", List.of("Angebot schreiben")),
                            new Branch("Abschluss", List.of("Termin vereinbaren"))))
                    : new Copy("Acquisition", "Acquisition", List.of(
                            new Branch("Leads", List.of("Review the list")),
                            new Branch("Contact", List.of("Call", "Follow up")),
                            new Branch("Offer", List.of("Write the offer")),
                            new Branch("Close", List.of("Book a meeting"))));
        };
    }
}
