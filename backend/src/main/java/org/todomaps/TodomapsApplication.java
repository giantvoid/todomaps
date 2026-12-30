package org.todomaps;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class TodomapsApplication {

    public static void main(String[] args) {
        SpringApplication.run(TodomapsApplication.class, args);
    }
}
