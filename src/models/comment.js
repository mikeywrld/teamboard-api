import { DataTypes } from 'sequelize';

export function defineComment(sequelize) {
  return sequelize.define(
    'Comment',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      taskId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        field: 'task_id'
      },
      userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        field: 'user_id'
      },
      content: {
        type: DataTypes.TEXT,
        allowNull: false
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'created_at'
      }
    },
    {
      tableName: 'comments',
      timestamps: false,
      underscored: true,
      indexes: [{ fields: ['task_id', 'created_at'] }]
    }
  );
}
