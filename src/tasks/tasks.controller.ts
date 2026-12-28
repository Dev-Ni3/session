import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { UserId } from '../auth/user-id.decorator';
import { TaskIdPipe } from './task-id.pipe';
import { TasksService } from './tasks.service';
import { parseCreate, parseListQuery, parseUpdate } from './tasks.validation';
import { UserThrottlerGuard } from './user-throttler.guard';

@Controller('api/tasks')
@UseGuards(AuthGuard, UserThrottlerGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@UserId() userId: string, @Query() query: Record<string, unknown>) {
    return this.tasksService.list(userId, parseListQuery(query));
  }

  @Post()
  create(@UserId() userId: string, @Body() body: unknown) {
    return this.tasksService.create(userId, parseCreate(body));
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  get(@UserId() userId: string, @Param('id', TaskIdPipe) id: string) {
    return this.tasksService.get(userId, id);
  }

  @Patch(':id')
  update(
    @UserId() userId: string,
    @Param('id', TaskIdPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.tasksService.update(userId, id, parseUpdate(body));
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@UserId() userId: string, @Param('id', TaskIdPipe) id: string) {
    return this.tasksService.remove(userId, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(@UserId() userId: string, @Param('id', TaskIdPipe) id: string) {
    return this.tasksService.restore(userId, id);
  }
}
