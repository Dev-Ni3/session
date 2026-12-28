import { Injectable, NotFoundException, PipeTransform } from '@nestjs/common';
import { isUuid } from '../common/is-uuid';

/** An ID that is not a UUID cannot belong to a task, so it is a 404. */
@Injectable()
export class TaskIdPipe implements PipeTransform<string, string> {
  transform(id: string): string {
    if (!isUuid(id)) {
      throw new NotFoundException('Task not found');
    }
    return id;
  }
}
