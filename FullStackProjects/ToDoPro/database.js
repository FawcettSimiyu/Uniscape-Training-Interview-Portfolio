const sqlite3 = require('sqlite3').verbose();
const path = require('path');

class Database {
    constructor() {
        this.db = new sqlite3.Database('./todopro.db', (err) => {
            if (err) {
                console.error('Error opening database:', err);
            } else {
                console.log('Connected to SQLite database');
                this.init();
            }
        });
    }

    async init() {
        try {
            // Create tables first
            await this.createTables();
            // Then create indexes
            await this.createIndexes();
            // Then insert sample data
            await this.insertSampleData();
        } catch (error) {
            console.error('Error during initialization:', error);
        }
    }

    createTables() {
        return new Promise((resolve, reject) => {
            const queries = [
                `CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT UNIQUE NOT NULL,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    full_name TEXT NOT NULL,
                    bio TEXT,
                    profile_picture TEXT,
                    notification_preferences TEXT DEFAULT '{"email": true, "reminders": true, "weekly_reports": false}',
                    theme_preference TEXT DEFAULT 'light',
                    items_per_page INTEGER DEFAULT 10,
                    default_task_view TEXT DEFAULT 'list',
                    auto_logout INTEGER DEFAULT 30,
                    anonymous_data INTEGER DEFAULT 1,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )`,

                `CREATE TABLE IF NOT EXISTS categories (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    color TEXT DEFAULT '#17a2b8',
                    description TEXT,
                    user_id INTEGER,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                    UNIQUE(name, user_id)
                )`,

                `CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_name TEXT NOT NULL,
                    description TEXT,
                    status TEXT DEFAULT 'Todo' CHECK(status IN ('Todo', 'In Progress', 'Complete')),
                    priority TEXT DEFAULT 'Medium' CHECK(priority IN ('Low', 'Medium', 'High')),
                    due_date DATE,
                    category_id INTEGER,
                    user_id INTEGER NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    completed_at DATETIME,
                    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                )`,

                `CREATE TABLE IF NOT EXISTS activities (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    activity_type TEXT CHECK(activity_type IN (
                        'task_created', 'task_updated', 'task_deleted', 'task_completed',
                        'category_created', 'category_updated', 'category_deleted', 'user_updated',
                        'status_changed', 'priority_changed', 'due_date_changed'
                    )),
                    description TEXT NOT NULL,
                    related_id INTEGER,
                    ip_address TEXT,
                    user_agent TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                )`,

                `CREATE TABLE IF NOT EXISTS notifications (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    type TEXT CHECK(type IN ('overdue', 'due_soon', 'reminder', 'system', 'achievement')),
                    title TEXT NOT NULL,
                    message TEXT NOT NULL,
                    related_id INTEGER,
                    is_read INTEGER DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    read_at DATETIME,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                )`,

                `CREATE TABLE IF NOT EXISTS user_preferences (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    preference_key TEXT NOT NULL,
                    preference_value TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                    UNIQUE(user_id, preference_key)
                )`,

                `CREATE TABLE IF NOT EXISTS task_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id INTEGER NOT NULL,
                    user_id INTEGER NOT NULL,
                    action_type TEXT CHECK(action_type IN (
                        'created', 'updated', 'status_changed', 'priority_changed', 
                        'due_date_changed', 'category_changed', 'completed'
                    )),
                    old_value TEXT,
                    new_value TEXT,
                    description TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                )`
            ];

            let completed = 0;
            queries.forEach(query => {
                this.db.run(query, (err) => {
                    if (err) {
                        console.error('Error creating table:', err);
                        reject(err);
                    } else {
                        completed++;
                        if (completed === queries.length) {
                            console.log('All tables created successfully');
                            resolve();
                        }
                    }
                });
            });
        });
    }

    createIndexes() {
        return new Promise((resolve, reject) => {
            const queries = [
                `CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks(user_id)`,
                `CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date)`,
                `CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status)`,
                `CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks(priority)`,
                `CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id)`,
                `CREATE INDEX IF NOT EXISTS idx_activities_user_id ON activities(user_id)`,
                `CREATE INDEX IF NOT EXISTS idx_activities_created_at ON activities(created_at)`,
                `CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id)`,
                `CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read)`,
                `CREATE INDEX IF NOT EXISTS idx_task_history_task_id ON task_history(task_id)`,
                `CREATE INDEX IF NOT EXISTS idx_task_history_user_id ON task_history(user_id)`
            ];

            let completed = 0;
            queries.forEach(query => {
                this.db.run(query, (err) => {
                    if (err) {
                        console.error('Error creating index:', err);
                        // Don't reject here, just log and continue
                        console.log('Index might already exist, continuing...');
                    }
                    completed++;
                    if (completed === queries.length) {
                        console.log('All indexes processed');
                        resolve();
                    }
                });
            });
        });
    }

    async insertSampleData() {
        try {
            // Check if sample data already exists
            const row = await this.get("SELECT COUNT(*) as count FROM users");
            
            if (row.count === 0) {
                console.log('Inserting sample data...');
                await this.insertUsers();
            } else {
                console.log('Sample data already exists');
            }
        } catch (error) {
            console.error('Error checking sample data:', error);
        }
    }

    async insertUsers() {
        try {
            const result = await this.run(`
                INSERT INTO users (username, email, password_hash, full_name, bio, notification_preferences) VALUES 
                ('john_doe', 'john.doe@example.com', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'John Doe', 'Product manager and team lead at Tech Corp', '{"email": true, "reminders": true, "weekly_reports": true, "monthly_insights": true}')
            `);
            
            console.log('Sample user inserted with ID:', result.id);
            await this.insertCategoriesAndTasks(result.id);
        } catch (error) {
            console.error('Error inserting users:', error);
        }
    }

    async insertCategoriesAndTasks(userId) {
        try {
            // Insert categories
            const categories = [
                ['Work', '#28a745', 'Work-related tasks and projects', userId],
                ['Personal', '#17a2b8', 'Personal tasks and errands', userId],
                ['Health', '#dc3545', 'Health and fitness activities', userId],
                ['Education', '#ffc107', 'Learning and educational tasks', userId],
                ['Finance', '#6f42c1', 'Financial planning and management', userId],
                ['Shopping', '#fd7e14', 'Shopping lists and purchases', userId]
            ];

            const categoryIds = [];
            for (const category of categories) {
                const result = await this.run(
                    'INSERT INTO categories (name, color, description, user_id) VALUES (?, ?, ?, ?)',
                    category
                );
                categoryIds.push(result.id);
                console.log('Category inserted with ID:', result.id);
            }

            // Get current date for sample tasks
            const today = new Date();
            const yesterday = new Date(today);
            yesterday.setDate(yesterday.getDate() - 1);
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);
            const nextWeek = new Date(today);
            nextWeek.setDate(nextWeek.getDate() + 7);
            const lastWeek = new Date(today);
            lastWeek.setDate(lastWeek.getDate() - 7);

            // Insert tasks with various due dates for notification testing
            const tasks = [
                // Overdue tasks
                ['Complete project proposal', 'Finish the project proposal document for client review', 'In Progress', 'High', yesterday.toISOString().split('T')[0], categoryIds[0], userId],
                ['Pay electricity bill', 'Monthly utility payment - URGENT', 'Todo', 'High', lastWeek.toISOString().split('T')[0], categoryIds[4], userId],
                ['Submit timesheet', 'Weekly timesheet submission', 'Todo', 'Medium', yesterday.toISOString().split('T')[0], categoryIds[0], userId],
                
                // Due soon tasks (today and tomorrow)
                ['Prepare presentation', 'Create slides for the team meeting', 'Todo', 'Medium', today.toISOString().split('T')[0], categoryIds[0], userId],
                ['Buy groceries', 'Milk, eggs, bread, and fruits', 'Todo', 'Low', tomorrow.toISOString().split('T')[0], categoryIds[5], userId],
                ['Doctor appointment', 'Annual health checkup', 'Todo', 'High', tomorrow.toISOString().split('T')[0], categoryIds[2], userId],
                
                // Completed tasks
                ['Gym workout', 'Cardio and strength training session', 'Complete', 'Medium', lastWeek.toISOString().split('T')[0], categoryIds[2], userId],
                ['Team meeting', 'Weekly team sync meeting', 'Complete', 'Medium', lastWeek.toISOString().split('T')[0], categoryIds[0], userId],
                ['Read book chapter', 'Finish reading chapter 5 of programming book', 'Complete', 'Low', yesterday.toISOString().split('T')[0], categoryIds[3], userId],
                
                // Future tasks
                ['Read book', 'Finish reading the new programming book', 'In Progress', 'Low', nextWeek.toISOString().split('T')[0], categoryIds[3], userId],
                ['Plan vacation', 'Research and book vacation for next month', 'Todo', 'Low', nextWeek.toISOString().split('T')[0], categoryIds[1], userId],
                ['Investment review', 'Quarterly investment portfolio review', 'Todo', 'Medium', nextWeek.toISOString().split('T')[0], categoryIds[4], userId]
            ];

            const taskIds = [];
            for (const task of tasks) {
                const result = await this.run(
                    'INSERT INTO tasks (task_name, description, status, priority, due_date, category_id, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
                    task
                );
                taskIds.push(result.id);
                console.log('Task inserted with ID:', result.id);
            }

            // Insert activities
            const activities = [
                [userId, 'task_created', 'Created task "Complete project proposal"', taskIds[0]],
                [userId, 'task_created', 'Created task "Prepare presentation"', taskIds[3]],
                [userId, 'task_completed', 'Completed task "Gym workout"', taskIds[6]],
                [userId, 'task_completed', 'Completed task "Team meeting"', taskIds[7]],
                [userId, 'task_completed', 'Completed task "Read book chapter"', taskIds[8]],
                [userId, 'category_created', 'Created category "Work"', categoryIds[0]],
                [userId, 'category_created', 'Created category "Personal"', categoryIds[1]],
                [userId, 'category_created', 'Created category "Health"', categoryIds[2]],
                [userId, 'user_updated', 'Updated profile information', userId],
                [userId, 'status_changed', 'Changed status of "Gym workout" to Complete', taskIds[6]],
                [userId, 'priority_changed', 'Changed priority of "Pay electricity bill" to High', taskIds[1]]
            ];

            for (const activity of activities) {
                await this.run(
                    'INSERT INTO activities (user_id, activity_type, description, related_id) VALUES (?, ?, ?, ?)',
                    activity
                );
            }

            // Insert sample notifications
            const notifications = [
                [userId, 'overdue', 'Overdue Task', 'Project proposal was due yesterday', taskIds[0], 0],
                [userId, 'overdue', 'Overdue Task', 'Electricity bill payment is overdue', taskIds[1], 0],
                [userId, 'due_soon', 'Task Due Soon', 'Team presentation is due today', taskIds[3], 0],
                [userId, 'due_soon', 'Task Due Soon', 'Grocery shopping due tomorrow', taskIds[4], 0],
                [userId, 'system', 'Welcome to ToDoPro', 'Get started by creating your first task!', null, 1],
                [userId, 'achievement', 'Productivity Milestone', 'You completed 3 tasks this week!', null, 1]
            ];

            for (const notification of notifications) {
                await this.run(
                    'INSERT INTO notifications (user_id, type, title, message, related_id, is_read) VALUES (?, ?, ?, ?, ?, ?)',
                    notification
                );
            }

            // Insert task history for some tasks
            const taskHistory = [
                [taskIds[6], userId, 'status_changed', 'In Progress', 'Complete', 'Marked task as completed'],
                [taskIds[7], userId, 'status_changed', 'Todo', 'Complete', 'Marked task as completed'],
                [taskIds[1], userId, 'priority_changed', 'Medium', 'High', 'Increased priority due to urgency'],
                [taskIds[0], userId, 'due_date_changed', lastWeek.toISOString().split('T')[0], yesterday.toISOString().split('T')[0], 'Extended deadline']
            ];

            for (const history of taskHistory) {
                await this.run(
                    'INSERT INTO task_history (task_id, user_id, action_type, old_value, new_value, description) VALUES (?, ?, ?, ?, ?, ?)',
                    history
                );
            }

            console.log('All sample data inserted successfully');
        } catch (error) {
            console.error('Error inserting categories and tasks:', error);
        }
    }

    // Notification-related methods
    async getReminders(userId) {
        try {
            // Get overdue tasks (due date passed and not completed)
            const overdueTasks = await this.all(`
                SELECT id, task_name, due_date, priority, status
                FROM tasks
                WHERE user_id = ? 
                AND due_date < date('now') 
                AND status != 'Complete'
                ORDER BY due_date ASC
            `, [userId]);

            // Get tasks due in next 3 days
            const dueSoonTasks = await this.all(`
                SELECT id, task_name, due_date, priority, status
                FROM tasks
                WHERE user_id = ? 
                AND due_date BETWEEN date('now') AND date('now', '+3 days')
                AND status != 'Complete'
                ORDER BY due_date ASC
            `, [userId]);

            // Get unread notifications count
            const unreadNotifications = await this.get(`
                SELECT COUNT(*) as count FROM notifications 
                WHERE user_id = ? AND is_read = 0
            `, [userId]);

            return {
                overdueTasks: overdueTasks || [],
                dueSoonTasks: dueSoonTasks || [],
                unreadNotifications: unreadNotifications.count || 0
            };
        } catch (error) {
            console.error('Error getting reminders:', error);
            return { overdueTasks: [], dueSoonTasks: [], unreadNotifications: 0 };
        }
    }

    async getTaskSummary(userId) {
        try {
            const summary = await this.get(`
                SELECT 
                    COUNT(*) as totalTasks,
                    SUM(CASE WHEN status = 'Complete' THEN 1 ELSE 0 END) as completedTasks,
                    SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) as inProgressTasks,
                    SUM(CASE WHEN status = 'Todo' THEN 1 ELSE 0 END) as todoTasks,
                    SUM(CASE WHEN due_date < date('now') AND status != 'Complete' THEN 1 ELSE 0 END) as overdueTasks,
                    SUM(CASE WHEN due_date BETWEEN date('now') AND date('now', '+3 days') AND status != 'Complete' THEN 1 ELSE 0 END) as dueSoonTasks
                FROM tasks 
                WHERE user_id = ?
            `, [userId]);

            return {
                totalTasks: summary.totalTasks || 0,
                completedTasks: summary.completedTasks || 0,
                inProgressTasks: summary.inProgressTasks || 0,
                todoTasks: summary.todoTasks || 0,
                overdueTasks: summary.overdueTasks || 0,
                dueSoonTasks: summary.dueSoonTasks || 0
            };
        } catch (error) {
            console.error('Error getting task summary:', error);
            return {
                totalTasks: 0,
                completedTasks: 0,
                inProgressTasks: 0,
                todoTasks: 0,
                overdueTasks: 0,
                dueSoonTasks: 0
            };
        }
    }

    async getRecentActivities(userId, limit = 10) {
        try {
            const activities = await this.all(`
                SELECT a.*, t.task_name, c.name as category_name
                FROM activities a
                LEFT JOIN tasks t ON a.related_id = t.id AND a.activity_type LIKE 'task_%'
                LEFT JOIN categories c ON a.related_id = c.id AND a.activity_type LIKE 'category_%'
                WHERE a.user_id = ?
                ORDER BY a.created_at DESC
                LIMIT ?
            `, [userId, limit]);

            return activities || [];
        } catch (error) {
            console.error('Error getting recent activities:', error);
            return [];
        }
    }

    async createNotification(userId, type, title, message, relatedId = null) {
        try {
            const result = await this.run(
                'INSERT INTO notifications (user_id, type, title, message, related_id) VALUES (?, ?, ?, ?, ?)',
                [userId, type, title, message, relatedId]
            );
            return result;
        } catch (error) {
            console.error('Error creating notification:', error);
            throw error;
        }
    }

    async markNotificationAsRead(notificationId) {
        try {
            await this.run(
                'UPDATE notifications SET is_read = 1, read_at = CURRENT_TIMESTAMP WHERE id = ?',
                [notificationId]
            );
        } catch (error) {
            console.error('Error marking notification as read:', error);
            throw error;
        }
    }

    async markAllNotificationsAsRead(userId) {
        try {
            await this.run(
                'UPDATE notifications SET is_read = 1, read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND is_read = 0',
                [userId]
            );
        } catch (error) {
            console.error('Error marking all notifications as read:', error);
            throw error;
        }
    }

    async getUserNotifications(userId, limit = 20) {
        try {
            const notifications = await this.all(`
                SELECT n.*, t.task_name, t.due_date
                FROM notifications n
                LEFT JOIN tasks t ON n.related_id = t.id
                WHERE n.user_id = ?
                ORDER BY n.created_at DESC
                LIMIT ?
            `, [userId, limit]);

            return notifications || [];
        } catch (error) {
            console.error('Error getting user notifications:', error);
            return [];
        }
    }

    async getUnreadNotificationsCount(userId) {
        try {
            const result = await this.get(
                'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0',
                [userId]
            );
            return result.count || 0;
        } catch (error) {
            console.error('Error getting unread notifications count:', error);
            return 0;
        }
    }

    // Task history methods
    async logTaskAction(taskId, userId, actionType, oldValue, newValue, description) {
        try {
            await this.run(
                'INSERT INTO task_history (task_id, user_id, action_type, old_value, new_value, description) VALUES (?, ?, ?, ?, ?, ?)',
                [taskId, userId, actionType, oldValue, newValue, description]
            );
        } catch (error) {
            console.error('Error logging task action:', error);
        }
    }

    async getTaskHistory(taskId) {
        try {
            const history = await this.all(`
                SELECT * FROM task_history 
                WHERE task_id = ? 
                ORDER BY created_at DESC
            `, [taskId]);

            return history || [];
        } catch (error) {
            console.error('Error getting task history:', error);
            return [];
        }
    }

    // User preferences methods
    async getUserPreference(userId, key) {
        try {
            const result = await this.get(
                'SELECT preference_value FROM user_preferences WHERE user_id = ? AND preference_key = ?',
                [userId, key]
            );
            return result ? result.preference_value : null;
        } catch (error) {
            console.error('Error getting user preference:', error);
            return null;
        }
    }

    async setUserPreference(userId, key, value) {
        try {
            await this.run(
                `INSERT OR REPLACE INTO user_preferences (user_id, preference_key, preference_value, updated_at) 
                 VALUES (?, ?, ?, CURRENT_TIMESTAMP)`,
                [userId, key, value]
            );
        } catch (error) {
            console.error('Error setting user preference:', error);
            throw error;
        }
    }

    // Analytics methods
    async getAnalyticsData(userId) {
        try {
            // Status distribution
            const statusStats = await this.get(`
                SELECT 
                    SUM(CASE WHEN status = 'Todo' THEN 1 ELSE 0 END) as todoCount,
                    SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) as inProgressCount,
                    SUM(CASE WHEN status = 'Complete' THEN 1 ELSE 0 END) as completedCount
                FROM tasks 
                WHERE user_id = ?
            `, [userId]);

            // Priority distribution
            const priorityStats = await this.get(`
                SELECT 
                    SUM(CASE WHEN priority = 'High' THEN 1 ELSE 0 END) as highPriorityCount,
                    SUM(CASE WHEN priority = 'Medium' THEN 1 ELSE 0 END) as mediumPriorityCount,
                    SUM(CASE WHEN priority = 'Low' THEN 1 ELSE 0 END) as lowPriorityCount
                FROM tasks 
                WHERE user_id = ?
            `, [userId]);

            // Category distribution
            const categoryStats = await this.all(`
                SELECT c.name, c.color, COUNT(t.id) as taskCount
                FROM categories c
                LEFT JOIN tasks t ON c.id = t.category_id AND t.user_id = c.user_id
                WHERE c.user_id = ?
                GROUP BY c.id, c.name, c.color
                ORDER BY taskCount DESC
            `, [userId]);

            // Completion rate
            const totalTasks = (statusStats.todoCount || 0) + (statusStats.inProgressCount || 0) + (statusStats.completedCount || 0);
            const completionRate = totalTasks > 0 ? Math.round(((statusStats.completedCount || 0) / totalTasks) * 100) : 0;

            // Upcoming tasks
            const upcomingTasks = await this.all(`
                SELECT task_name, due_date, priority, status
                FROM tasks
                WHERE user_id = ? AND due_date BETWEEN date('now') AND date('now', '+7 days')
                ORDER BY due_date ASC
                LIMIT 10
            `, [userId]);

            // Performance metrics
            const performanceMetrics = await this.get(`
                SELECT 
                    ROUND(AVG(julianday(completed_at) - julianday(created_at)), 1) as avgCompletionTime,
                    SUM(CASE WHEN due_date >= completed_at AND status = 'Complete' THEN 1 ELSE 0 END) as onTimeCompletions,
                    COUNT(*) as totalCompleted
                FROM tasks
                WHERE user_id = ? AND status = 'Complete' AND completed_at IS NOT NULL
            `, [userId]);

            const onTimeRate = performanceMetrics.totalCompleted > 0 ? 
                Math.round((performanceMetrics.onTimeCompletions / performanceMetrics.totalCompleted) * 100) : 0;

            return {
                todoCount: statusStats.todoCount || 0,
                inProgressCount: statusStats.inProgressCount || 0,
                completedCount: statusStats.completedCount || 0,
                highPriorityCount: priorityStats.highPriorityCount || 0,
                mediumPriorityCount: priorityStats.mediumPriorityCount || 0,
                lowPriorityCount: priorityStats.lowPriorityCount || 0,
                categoryStats: categoryStats || [],
                completionRate,
                upcomingTasks: upcomingTasks || [],
                avgCompletionTime: performanceMetrics.avgCompletionTime || 0,
                onTimeRate,
                productivityScore: Math.round((completionRate + onTimeRate) / 2)
            };
        } catch (error) {
            console.error('Error getting analytics data:', error);
            return {
                todoCount: 0,
                inProgressCount: 0,
                completedCount: 0,
                highPriorityCount: 0,
                mediumPriorityCount: 0,
                lowPriorityCount: 0,
                categoryStats: [],
                completionRate: 0,
                upcomingTasks: [],
                avgCompletionTime: 0,
                onTimeRate: 0,
                productivityScore: 0
            };
        }
    }

    // Database operations
    all(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.all(sql, params, (err, rows) => {
                if (err) {
                    reject(err);
                } else {
                    resolve(rows);
                }
            });
        });
    }

    get(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.get(sql, params, (err, row) => {
                if (err) {
                    reject(err);
                } else {
                    resolve(row);
                }
            });
        });
    }

    run(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.run(sql, params, function(err) {
                if (err) {
                    reject(err);
                } else {
                    resolve({ id: this.lastID, changes: this.changes });
                }
            });
        });
    }

    // Close database connection
    close() {
        return new Promise((resolve, reject) => {
            this.db.close((err) => {
                if (err) {
                    reject(err);
                } else {
                    console.log('Database connection closed');
                    resolve();
                }
            });
        });
    }
}

module.exports = new Database();
