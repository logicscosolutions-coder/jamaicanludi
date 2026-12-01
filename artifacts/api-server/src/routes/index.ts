import { Router, type IRouter } from "express";
import healthRouter from "./health";
import roomsRouter from "./rooms";
import recordsRouter from "./records";

const router: IRouter = Router();

router.use(healthRouter);
router.use(roomsRouter);
router.use(recordsRouter);

export default router;
