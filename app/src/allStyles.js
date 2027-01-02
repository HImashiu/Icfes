// Every stylesheet, in one fixed order. Screens load on demand (lib/lazyScreen.js) but their styles cannot: a sheet that
// arrived later would win over styles.css and cx.css wherever the specificity ties. The base and the cx- layer go last.
import "./components/tour/tour.css";
import "./screens/study.css";
import "katex/dist/katex.min.css";
import "./lib/protect.css";
import "./components/print/booklet.css";
import "./screens/teacher/time.css";
import "./screens/teacher/bank.css";
import "./screens/builder/builder.css";
import "./screens/live.css";
import "./screens/results.css";
import "./screens/teach.css";
import "./screens/teacher/colegio.css";
import "./screens/presentation.css";
import "./screens/founder.css";
import "./screens/growth/growth.css";
import "./screens/friends.css";
import "../site/lamina.css"; // shared with the landing
import "./screens/album.css";
import "./styles.css";
import "./cx.css";
import "./screens/poster.css";
import "./layout.css";
import "./docente.css";
import "./phone.css";
