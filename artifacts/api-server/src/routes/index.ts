import { Router, type IRouter } from "express";
import healthRouter from "./health";
import voicesRouter from "./voices";
import generationsRouter from "./generations";
import summaryRouter from "./summary";
import settingsRouter from "./settings";

const router: IRouter = Router();

router.use(healthRouter);
router.use(voicesRouter);
router.use(generationsRouter);
router.use(summaryRouter);
router.use(settingsRouter);

export default router;
