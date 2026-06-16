import { Router, type IRouter } from "express";
import healthRouter from "./health";
import voicesRouter from "./voices";
import generationsRouter from "./generations";
import summaryRouter from "./summary";

const router: IRouter = Router();

router.use(healthRouter);
router.use(voicesRouter);
router.use(generationsRouter);
router.use(summaryRouter);

export default router;
