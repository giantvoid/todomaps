import "./styles.css";
import { App } from "./app";
import { startPublicMap } from "./public";

const published = location.pathname.match(/^\/p\/([a-z0-9]+)$/);
if (published?.[1]) {
  void startPublicMap(published[1]);
} else {
  const app = new App();
  void app.start();
}
