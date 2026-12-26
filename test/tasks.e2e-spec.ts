import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { sign } from 'jsonwebtoken';
import { join } from 'path';
import { Pool } from 'pg';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { TasksService } from '../src/tasks/tasks.service';

const SECRET = 'e2e-secret';
const databaseUrl = process.env.TEST_DATABASE_URL;

describe('Tasks API (e2e)', () => {
  let app: INestApplication;
  let pool: Pool;
  let token: string;

  const tokenFor = (userId: string) => sign({ sub: userId }, SECRET);
  const call = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path = '',
    as = token,
  ) =>
    request(app.getHttpServer())
      [method](`/api/tasks${path}`)
      .set('Authorization', `Bearer ${as}`);
  const create = async (body: object, as = token) =>
    (await call('post', '', as).send(body).expect(201)).body;
  const titles = async (query = '') =>
    (await call('get', query).expect(200)).body.items.map((t) => t.title);

  beforeAll(async () => {
    if (!databaseUrl) {
      throw new Error('Set TEST_DATABASE_URL to an empty PostgreSQL database');
    }
    process.env.DATABASE_URL = databaseUrl;
    process.env.JWT_SECRET = SECRET;
    delete process.env.JWT_PUBLIC_KEY;

    pool = new Pool({ connectionString: databaseUrl });
    await migrate(drizzle(pool), {
      migrationsFolder: join(__dirname, '..', 'drizzle'),
    });
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.init();
  });

  // Every test has its own user, so tests cannot see each other's tasks.
  beforeEach(() => {
    token = tokenFor(randomUUID());
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  describe('sign-in', () => {
    const unauthenticated = {
      error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue' },
    };

    it('returns 401 without a valid token', async () => {
      const server = app.getHttpServer();
      await request(server)
        .get('/api/tasks')
        .expect(401)
        .expect(unauthenticated);
      const badTokens = [
        'nonsense',
        sign({ sub: randomUUID() }, 'other-secret'),
        sign({ sub: randomUUID() }, SECRET, { expiresIn: -1 }),
        sign({ sub: 'not-a-uuid' }, SECRET),
        sign({ sub: randomUUID() }, null, { algorithm: 'none' }),
      ];
      for (const bad of badTokens) {
        await call('get', '', bad).expect(401);
      }
    });

    it('accepts a cookie, but only with the custom header for changes', async () => {
      const server = app.getHttpServer();
      const cookie = `other=1; access_token=${token}`;
      await request(server).get('/api/tasks').set('Cookie', cookie).expect(200);
      await request(server)
        .post('/api/tasks')
        .set('Cookie', cookie)
        .send({ title: 'Forged' })
        .expect(401);
      await request(server)
        .post('/api/tasks')
        .set('Cookie', cookie)
        .set('X-Requested-With', 'fetch')
        .send({ title: 'Real' })
        .expect(201);
    });
  });

  describe('create and get', () => {
    it('saves an active task with every field (AC1)', async () => {
      const task = await create({
        title: '  Pay electricity bill ',
        notes: 'Use the UPI autopay link',
        dueDate: '2026-12-28',
        priority: 'high',
        userId: randomUUID(),
      });
      expect(task).toEqual({
        id: expect.any(String),
        title: 'Pay electricity bill',
        notes: 'Use the UPI autopay link',
        dueDate: '2026-12-28',
        priority: 'high',
        completed: false,
        completedAt: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      await call('get', `/${task.id}`).expect(200).expect(task);
    });

    it('fills in the optional fields', async () => {
      expect(await create({ title: 'Only a title' })).toMatchObject({
        notes: '',
        dueDate: null,
        priority: 'medium',
      });
    });

    it.each([
      [{}, 'title'],
      [{ title: '   ' }, 'title'],
      [{ title: 'x'.repeat(121) }, 'title'],
      [{ title: 5 }, 'title'],
      [{ title: 'a\0b' }, 'title'],
      [{ title: 'a', notes: 'x'.repeat(1001) }, 'notes'],
      [{ title: 'a', dueDate: '2026-02-30' }, 'dueDate'],
      [{ title: 'a', dueDate: '' }, 'dueDate'],
      [{ title: 'a', priority: 'urgent' }, 'priority'],
    ])('rejects %j and saves nothing (AC2)', async (body, field) => {
      const response = await call('post').send(body).expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(Object.keys(response.body.error.fields)).toEqual([field]);
      expect(await titles()).toEqual([]);
    });

    it('accepts exactly 120 characters, counting an emoji as one', async () => {
      const title = '🎂'.repeat(120);
      expect((await create({ title })).title).toBe(title);
    });

    it('uses the shared error shape for malformed JSON', async () => {
      const response = await call('post')
        .set('Content-Type', 'application/json')
        .send('{"title":')
        .expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('update', () => {
    it('changes any field and keeps the rest (AC3)', async () => {
      const task = await create({ title: 'Old', dueDate: '2026-12-28' });
      const { body } = await call('patch', `/${task.id}`)
        .send({ title: 'New', dueDate: null })
        .expect(200);
      expect(body).toMatchObject({
        title: 'New',
        dueDate: null,
        priority: 'medium',
      });
      await call('get', `/${task.id}`).expect(200).expect(body);
    });

    it('completes once and clears the time on reopening (AC4, AC5)', async () => {
      const { id } = await create({ title: 'Task' });
      const patch = (completed: unknown) =>
        call('patch', `/${id}`).send({ completed });

      const done = (await patch(true).expect(200)).body;
      expect(done.completed).toBe(true);
      expect(done.completedAt).not.toBeNull();
      await patch(true).expect(200).expect(done);

      const reopened = (await patch(false).expect(200)).body;
      expect(reopened).toMatchObject({ completed: false, completedAt: null });
      await patch('yes').expect(400);
    });

    it('rejects an invalid change', async () => {
      const task = await create({ title: 'Task' });
      await call('patch', `/${task.id}`).send({ title: ' ' }).expect(400);
      await call('get', `/${task.id}`).expect(200).expect(task);
    });
  });

  describe('delete and restore', () => {
    it('hides the task, then returns it unchanged (AC6)', async () => {
      const task = await create({ title: 'Task', notes: 'Keep me' });
      await call('patch', `/${task.id}`).send({ completed: true });
      const before = (await call('get', `/${task.id}`)).body;

      await call('delete', `/${task.id}`).expect(204);
      await call('get', `/${task.id}`).expect(404);
      await call('patch', `/${task.id}`).send({ title: 'x' }).expect(404);
      await call('delete', `/${task.id}`).expect(404);
      expect((await call('get')).body.counts.all).toBe(0);

      await call('post', `/${task.id}/restore`).expect(200).expect(before);
      await call('post', `/${task.id}/restore`).expect(200).expect(before);
    });

    it('permanently removes only tasks deleted over 30 days ago', async () => {
      const [old, recent, live] = await Promise.all(
        ['old', 'recent', 'live'].map((title) => create({ title })),
      );
      const deletedDaysAgo = (id: string, days: number) =>
        pool.query(
          `UPDATE tasks SET deleted_at = now() - $2 * interval '1 day' WHERE id = $1`,
          [id, days],
        );
      await deletedDaysAgo(old.id, 31);
      await deletedDaysAgo(recent.id, 29);

      await app.get(TasksService).purgeDeleted();

      await call('post', `/${old.id}/restore`).expect(404);
      await call('post', `/${recent.id}/restore`).expect(200);
      await call('get', `/${live.id}`).expect(200);
    });
  });

  it('returns 404 for a task that belongs to someone else (AC10)', async () => {
    const task = await create({ title: 'Private' });
    const other = tokenFor(randomUUID());
    const notFound = {
      error: { code: 'NOT_FOUND', message: 'Task not found' },
    };

    await call('get', `/${task.id}`, other).expect(404).expect(notFound);
    await call('patch', `/${task.id}`, other).send({ title: 'x' }).expect(404);
    await call('delete', `/${task.id}`, other).expect(404);
    await call('post', `/${task.id}/restore`, other).expect(404);
    expect((await call('get', '', other)).body.items).toEqual([]);
    await call('get', `/${task.id}`).expect(200).expect(task);
    await call('get', '/not-a-uuid').expect(404).expect(notFound);
  });

  describe('list', () => {
    const seed = async () => {
      await create({ title: 'Undated', priority: 'high' });
      await create({ title: 'Later', dueDate: '2027-01-02', priority: 'low' });
      await create({
        title: 'Sooner',
        dueDate: '2026-12-24',
        notes: '50% off',
      });
      const done = await create({ title: 'Done', dueDate: '2026-01-01' });
      await call('patch', `/${done.id}`).send({ completed: true });
    };

    it('sorts active tasks first, by due date, priority or newest', async () => {
      await seed();
      expect(await titles()).toEqual(['Sooner', 'Later', 'Undated', 'Done']);
      expect(await titles('?sort=priority')).toEqual([
        'Undated',
        'Sooner',
        'Later',
        'Done',
      ]);
      expect(await titles('?sort=newest')).toEqual([
        'Sooner',
        'Later',
        'Undated',
        'Done',
      ]);
    });

    it('filters, while counts cover every task (AC7)', async () => {
      await seed();
      const { body } = await call('get', '?status=completed').expect(200);
      expect(body.items.map((task) => task.title)).toEqual(['Done']);
      expect(body.counts).toEqual({ all: 4, active: 3, completed: 1 });
      expect(await titles('?status=active&priority=low')).toEqual(['Later']);
    });

    it('searches titles and notes, ignoring case (AC8)', async () => {
      await seed();
      expect(await titles('?q=SOON')).toEqual(['Sooner']);
      expect(await titles('?q=OFF')).toEqual(['Sooner']);
      // Wildcards are ordinary characters.
      expect(await titles(`?q=${encodeURIComponent('%')}`)).toEqual(['Sooner']);
      expect(await titles('?q=_')).toEqual([]);
    });

    it.each(['due', 'priority', 'newest'])(
      'pages through every task once when sorted by %s',
      async (sort) => {
        await seed();
        // Tasks created in one statement share a timestamp, so IDs break ties.
        const { rows } = await pool.query(
          `INSERT INTO tasks (user_id, title)
           SELECT user_id, 'Tie ' || n FROM tasks, generate_series(1, 5) n
           WHERE id = $1 RETURNING id`,
          [(await call('get')).body.items[0].id],
        );
        expect(rows).toHaveLength(5);

        const all = (await call('get', `?sort=${sort}`)).body;
        expect(all.items).toHaveLength(9);
        expect(all.nextCursor).toBeNull();

        const paged = [];
        let cursor = '';
        do {
          const { body } = await call(
            'get',
            `?sort=${sort}&limit=2${cursor && `&cursor=${cursor}`}`,
          ).expect(200);
          paged.push(...body.items);
          cursor = body.nextCursor;
        } while (cursor);
        expect(paged).toEqual(all.items);
      },
    );

    it.each([
      ['status=done', 'status'],
      ['priority=urgent', 'priority'],
      ['sort=title', 'sort'],
      ['limit=0', 'limit'],
      ['limit=101', 'limit'],
      ['cursor=abc', 'cursor'],
      ['q=a&q=b', 'q'],
      [`q=${'x'.repeat(201)}`, 'q'],
    ])('rejects ?%s', async (query, field) => {
      const { body } = await call('get', `?${query}`).expect(400);
      expect(Object.keys(body.error.fields)).toEqual([field]);
    });
  });

  it('limits each user to 120 requests a minute', async () => {
    for (let i = 0; i < 120; i++) {
      await call('get', '/not-a-uuid').expect(404);
    }
    const { body } = await call('get').expect(429);
    expect(body.error.code).toBe('TOO_MANY_REQUESTS');
    await call('get', '', tokenFor(randomUUID())).expect(200);
  });

  it('hides the details of an unexpected failure', async () => {
    const service = app.get(TasksService);
    jest.spyOn(service, 'list').mockRejectedValueOnce(new Error('secret'));
    await call('get')
      .expect(500)
      .expect({
        error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
      });
  });

  it('leaves the errors of other routes as they were', () =>
    request(app.getHttpServer())
      .get('/missing')
      .expect(404)
      .expect((response) => expect(response.body.statusCode).toBe(404)));
});
