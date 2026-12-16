import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load configuration
const configPath = path.join(__dirname, 'config.json');
let config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const BASE_URL = 'https://ag.mos.ru';
const LOG_FILE = path.join(__dirname, 'bot.log');

class Logger {
  constructor(level = 'info') {
    this.level = level;
    this.logs = [];
  }

  info(msg) {
    this.log('INFO', msg);
  }

  warn(msg) {
    this.log('WARN', msg);
  }

  error(msg) {
    this.log('ERROR', msg);
  }

  debug(msg) {
    if (this.level === 'debug') this.log('DEBUG', msg);
  }

  log(level, msg) {
    const timestamp = new Date().toISOString();
    const line = `[${timestamp}] [${level}] ${msg}`;
    console.log(line);
    this.logs.push(line);
  }

  saveReport(filepath) {
    fs.writeFileSync(filepath, this.logs.join('\n'), 'utf8');
  }
}

class ActiveCitizenBot {
  constructor(config) {
    this.config = config;
    this.logger = new Logger(config.logging.level);
    this.browser = null;
    this.page = null;
    this.stats = {
      pollsCompleted: 0,
      noveltiesRated: 0,
      newsRated: 0,
      errors: 0,
      captchaEncountered: 0
    };
    this.running = false;
  }

  async launch() {
    this.logger.info('Launching browser...');
    
    const userDataDir = path.join(__dirname, this.config.browser.userDataDir);
    
    this.browser = await puppeteer.launch({
      headless: this.config.browser.headless ? 'new' : false,
      userDataDir,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--disable-gpu',
        '--window-size=1920,1080'
      ],
      timeout: this.config.browser.timeout
    });

    this.page = await this.browser.newPage();
    
    await this.page.setViewport({ width: 1920, height: 1080 });
    
    await this.page.setUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );

    this.logger.info('Browser launched successfully');
  }

  async navigateTo(path) {
    const url = BASE_URL + path;
    this.logger.info(`Navigating to: ${url}`);
    await this.page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
    await this.waitForSite();
  }

  async waitForSite() {
    await this.page.waitForSelector('main', { timeout: 10000 }).catch(() => {
      this.logger.warn('Main content not found');
    });
  }

  async isCaptcha() {
    const content = await this.page.content();
    const captchaPatterns = [
      /captcha/i,
      /капч/i,
      /подтвердите.*робот/i,
      /проверка.*безопасн/i,
      /введите.*символ/i,
      /not robot/i,
      /security check/i
    ];

    for (const pattern of captchaPatterns) {
      if (pattern.test(content)) return true;
    }

    const captchaElements = await this.page.$$(
      'iframe[src*="captcha"], iframe[src*="challenge"], [class*="captcha" i], [id*="captcha" i], .smart-captcha'
    );

    return captchaElements.length > 0;
  }

  async handleCaptcha() {
    this.logger.warn('CAPTCHA detected! Stopping automation.');
    this.stats.captchaEncountered++;
    return false;
  }

  async getActivePolls() {
    this.logger.info('Fetching active polls...');
    await this.navigateTo('/polls?filters=active');
    
    const polls = await this.page.evaluate(() => {
      const cards = [];
      const links = document.querySelectorAll('main a[href]');
      
      links.forEach(link => {
        const href = link.getAttribute('href') || '';
        if (!href.match(/^\/(?:polls\/|polls\?)/)) return;
        
        const titleEl = link.querySelector('agmui-card-title, .title, h3, h2');
        const title = titleEl ? titleEl.innerText.trim() : '';
        
        const text = link.innerText || '';
        const done = /(?:ваш голос учт[ёе]н|вы (?:уже )?(?:проголосовали|оценили)|голосование завершено)/i.test(text);
        const points = text.match(/\+\s*(\d+)\s*Б/)?.[1] || null;
        const deadline = text.match(/до (?:завершения\s*[—–-]\s*)?\d+\s+[а-яё]+/i)?.[0] || '';
        
        if (title && !done) {
          cards.push({
            url: href.split('?')[0].split('#')[0],
            title,
            points,
            deadline
          });
        }
      });
      
      return cards;
    });

    this.logger.info(`Found ${polls.length} active polls`);
    return polls;
  }

  async getActiveNovelties() {
    this.logger.info('Fetching active novelties...');
    await this.navigateTo('/novelties?filters=active');
    
    const novelties = await this.page.evaluate(() => {
      const cards = [];
      const links = document.querySelectorAll('main a[href]');
      
      links.forEach(link => {
        const href = link.getAttribute('href') || '';
        if (!href.startsWith('/novelties/')) return;
        
        const titleEl = link.querySelector('agmui-card-title, .title, h3, h2');
        const title = titleEl ? titleEl.innerText.trim() : '';
        
        const text = link.innerText || '';
        const done = /(?:вы оценили|оценка завершена|ваша оценка принята)/i.test(text);
        const points = text.match(/\+\s*(\d+)\s*Б/)?.[1] || null;
        const deadline = text.match(/до (?:завершения\s*[—–-]\s*)?\d+\s+[а-яё]+/i)?.[0] || '';
        
        if (title && !done) {
          cards.push({
            url: href.split('?')[0].split('#')[0],
            title,
            points,
            deadline
          });
        }
      });
      
      return cards;
    });

    this.logger.info(`Found ${novelties.length} active novelties`);
    return novelties;
  }

  async getActiveNews() {
    this.logger.info('Fetching active news...');
    await this.navigateTo('/news');
    
    const news = await this.page.evaluate(() => {
      const cards = [];
      const links = document.querySelectorAll('main a[href]');
      
      links.forEach(link => {
        const href = link.getAttribute('href') || '';
        if (!href.startsWith('/news/')) return;
        
        const titleEl = link.querySelector('agmui-card-title, .title, h3, h2');
        const title = titleEl ? titleEl.innerText.trim() : '';
        
        const text = link.innerText || '';
        const done = /(?:вы оценили|оценка завершена)/i.test(text);
        
        if (title && !done) {
          cards.push({
            url: href.split('?')[0].split('#')[0],
            title
          });
        }
      });
      
      return cards;
    });

    this.logger.info(`Found ${news.length} active news`);
    return news;
  }

  async completePoll(pollUrl) {
    this.logger.info(`Completing poll: ${pollUrl}`);
    await this.navigateTo(pollUrl);
    
    if (await this.isCaptcha()) {
      await this.handleCaptcha();
      return false;
    }

    const maxAttempts = 10;
    let attempts = 0;

    while (attempts < maxAttempts) {
      attempts++;
      
      const result = await this.page.evaluate(() => {
        const main = document.querySelector('main');
        if (!main) return { done: true, reason: 'No main element' };

        const pollProcess = main.querySelector('ag-poll-process');
        if (!pollProcess) return { done: true, reason: 'No poll process' };

        const activeQuestion = pollProcess.querySelector('.question-block .question-button_active h3.text-question');
        const questions = pollProcess.querySelectorAll('ag-poll-question h3.text-question');
        
        const currentQuestion = activeQuestion || questions[questions.length - 1];
        if (!currentQuestion) return { done: true, reason: 'No question found' };

        const variants = pollProcess.querySelectorAll('ag-poll-variant');
        const options = [];
        
        variants.forEach(v => {
          const input = v.querySelector('input');
          const label = v.querySelector('.text')?.innerText.trim();
          if (input && label && ['radio', 'checkbox'].includes(input.type)) {
            options.push({ label, type: input.type, element: input });
          }
        });

        if (options.length === 0) return { done: true, reason: 'No options' };

        const submitButton = pollProcess.querySelector('button:not([disabled]):not([aria-disabled="true"])');
        if (!submitButton) return { done: false, reason: 'No submit button' };

        return {
          done: false,
          options: options.map(o => o.label),
          submitButtonText: submitButton.innerText.trim(),
          isLast: /завершить|проголосовать/i.test(submitButtonText.trim())
        };
      });

      if (result.done) {
        this.logger.debug(`Poll step: ${result.reason}`);
        break;
      }

      const randomOption = result.options[Math.floor(Math.random() * result.options.length)];
      this.logger.debug(`Selecting: ${randomOption}`);
      
      await this.page.evaluate((label) => {
        const main = document.querySelector('main');
        const variants = main?.querySelectorAll('ag-poll-variant');
        variants?.forEach(v => {
          const input = v.querySelector('input');
          const text = v.querySelector('.text')?.innerText.trim();
          if (input && text === label && !input.disabled) {
            input.click();
          }
        });
      }, randomOption);

      await this.page.waitForTimeout(500);

      const submitResult = await this.page.evaluate(() => {
        const main = document.querySelector('main');
        const pollProcess = main?.querySelector('ag-poll-process');
        const submitButton = pollProcess?.querySelector('button:not([disabled]):not([aria-disabled="true"])');
        if (!submitButton) return false;
        
        const text = submitButton.innerText.trim().toLowerCase();
        return /завершить|проголосовать|далее|следующий|ответить/i.test(text);
      });

      if (submitResult) {
        await this.page.evaluate(() => {
          const main = document.querySelector('main');
          const pollProcess = main?.querySelector('ag-poll-process');
          const submitButton = pollProcess?.querySelector('button:not([disabled]):not([aria-disabled="true"])');
          submitButton?.click();
        });
        await this.page.waitForTimeout(1000);
      }
    }

    this.stats.pollsCompleted++;
    this.logger.info('Poll completed');
    return true;
  }

  async rateNovelty(noveltyUrl) {
    this.logger.info(`Rating novelty: ${noveltyUrl}`);
    await this.navigateTo(noveltyUrl);
    
    if (await this.isCaptcha()) {
      await this.handleCaptcha();
      return false;
    }

    const ratings = ['Отлично', 'Хорошо', 'Не знаю', 'Не очень', 'Плохо'];
    const randomRating = ratings[Math.floor(Math.random() * ratings.length)];

    this.logger.info(`Applying rating: ${randomRating}`);

    const result = await this.page.evaluate((rating) => {
      const main = document.querySelector('main');
      if (!main) return false;

      const ratingStars = main.querySelector('agmui-rating-stars');
      if (!ratingStars) return false;

      const buttons = ratingStars.querySelectorAll('button');
      for (const button of buttons) {
        if (button.innerText.trim() === rating && !button.disabled) {
          button.click();
          return true;
        }
      }
      return false;
    }, randomRating);

    if (result) {
      await this.page.waitForTimeout(1500);
      this.stats.noveltiesRated++;
      this.logger.info('Novelty rated successfully');
      return true;
    }

    this.logger.warn('Could not apply rating');
    return false;
  }

  async rateNews(newsUrl) {
    this.logger.info(`Rating news: ${newsUrl}`);
    await this.navigateTo(newsUrl);
    
    if (await this.isCaptcha()) {
      await this.handleCaptcha();
      return false;
    }

    const result = await this.page.evaluate(() => {
      const main = document.querySelector('main');
      if (!main) return false;

      const likeButton = main.querySelector('.likes-block__share button');
      if (!likeButton) return false;

      likeButton.click();
      return true;
    });

    if (result) {
      await this.page.waitForTimeout(1500);
      this.stats.newsRated++;
      this.logger.info('News rated successfully');
      return true;
    }

    this.logger.warn('Could not rate news');
    return false;
  }

  async run() {
    this.running = true;
    this.logger.info('Starting automation...');

    try {
      await this.launch();
      await this.navigateTo('/novelties?filters=active');

      if (this.config.automation.polls.enabled) {
        const polls = await this.getActivePolls();
        const maxPolls = Math.min(polls.length, this.config.automation.polls.maxPolls);
        
        for (let i = 0; i < maxPolls; i++) {
          if (!this.running) break;
          if (await this.isCaptcha()) break;
          
          await this.completePoll(polls[i].url);
          await this.page.waitForTimeout(this.config.automation.polls.delayBetweenPolls);
        }
      }

      if (this.config.automation.novelties.enabled) {
        const novelties = await this.getActiveNovelties();
        const maxNovelties = Math.min(novelties.length, this.config.automation.novelties.maxNovelties);
        
        for (let i = 0; i < maxNovelties; i++) {
          if (!this.running) break;
          if (await this.isCaptcha()) break;
          
          await this.rateNovelty(novelties[i].url);
          await this.page.waitForTimeout(this.config.automation.novelties.delayBetweenNovelties);
        }
      }

      if (this.config.automation.news.enabled) {
        const news = await this.getActiveNews();
        const maxNews = Math.min(news.length, this.config.automation.news.maxNews);
        
        for (let i = 0; i < maxNews; i++) {
          if (!this.running) break;
          if (await this.isCaptcha()) break;
          
          await this.rateNews(news[i].url);
          await this.page.waitForTimeout(this.config.automation.news.delayBetweenNews);
        }
      }

      this.logger.info('Automation completed');
      this.logger.info(`Stats: ${JSON.stringify(this.stats)}`);

      if (this.config.logging.saveReport) {
        const reportPath = path.join(__dirname, `report-${Date.now()}.log`);
        this.logger.saveReport(reportPath);
        this.logger.info(`Report saved: ${reportPath}`);
      }
    } catch (error) {
      this.logger.error(`Automation failed: ${error.message}`);
      this.stats.errors++;
    } finally {
      await this.stop();
    }
  }

  async stop() {
    this.running = false;
    if (this.browser) {
      await this.browser.close();
      this.logger.info('Browser closed');
    }
  }
}

const bot = new ActiveCitizenBot(config);
bot.run().catch(console.error);
