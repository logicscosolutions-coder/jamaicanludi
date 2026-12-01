import { Router, type IRouter } from "express";
import healthRouter from "./health";
import roomsRouter from "./rooms";
import recordsRouter from "./records";
import feedbackRouter from "./feedback";

const router: IRouter = Router();

router.use(healthRouter);
router.use(roomsRouter);
router.use(recordsRouter);
router.use(feedbackRouter);

export default router;
