import { Controller, Get, Res } from '@nestjs/common';
import { Response } from 'express';
import { join } from 'path';

export const WEB_ROOT = join(__dirname, '..', '..', 'web', 'dist');

/** Serves the Tasks screen, which is built from the web folder. */
@Controller('tasks')
export class TasksPageController {
  @Get()
  page(@Res() response: Response) {
    response.sendFile('index.html', { root: WEB_ROOT });
  }
}
