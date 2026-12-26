import "./ui/styles.css";
import { mountApp } from "./ui/app";

const root = document.querySelector("#app");
if (!(root instanceof HTMLElement)) {
  throw new Error("missing #app root");
}
mountApp(root);
